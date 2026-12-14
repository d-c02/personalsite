// sfml-web: sf::Window on the page's #canvas, plus Keyboard, Mouse and the GL context.
// Events come from the browser's DOM events (Emscripten's HTML5 API) and queue up for pollEvent.
#include <SFML/Window/Window.hpp>
#include <SFML/Window/Event.hpp>
#include <SFML/Window/Keyboard.hpp>
#include <SFML/Window/Mouse.hpp>
#include <SFML/Window/GlResource.hpp>
#include <SFML/System/Web.hpp>
#include <SFML/System/Err.hpp>
#include <emscripten.h>
#include <emscripten/html5.h>
#include <cstring>
#include <deque>
#include <string>

namespace
{
const char* const CANVAS = "#canvas";

std::deque<sf::Event> events;
bool keys[sf::Keyboard::KeyCount];
bool buttons[sf::Mouse::ButtonCount];
sf::Vector2i mouse;
bool keyRepeat = true;
EMSCRIPTEN_WEBGL_CONTEXT_HANDLE context = 0;

// DOM KeyboardEvent.code to SFML's key, by physical position like SFML on desktop.
sf::Keyboard::Key keyFromCode(const char* code)
{
    using K = sf::Keyboard;
    if (!std::strncmp(code, "Key", 3) && code[3] && !code[4])
        return static_cast<K::Key>(K::A + (code[3] - 'A'));
    if (!std::strncmp(code, "Digit", 5) && code[5] && !code[6])
        return static_cast<K::Key>(K::Num0 + (code[5] - '0'));
    if (!std::strncmp(code, "Numpad", 6) && code[6] >= '0' && code[6] <= '9' && !code[7])
        return static_cast<K::Key>(K::Numpad0 + (code[6] - '0'));
    if (code[0] == 'F' && code[1] >= '1' && code[1] <= '9')
    {
        int n = std::atoi(code + 1);
        if (n >= 1 && n <= 15)
            return static_cast<K::Key>(K::F1 + n - 1);
    }
    static const struct { const char* code; K::Key key; } named[] = {
        {"Escape", K::Escape}, {"ControlLeft", K::LControl}, {"ShiftLeft", K::LShift}, {"AltLeft", K::LAlt},
        {"MetaLeft", K::LSystem}, {"ControlRight", K::RControl}, {"ShiftRight", K::RShift}, {"AltRight", K::RAlt},
        {"MetaRight", K::RSystem}, {"ContextMenu", K::Menu}, {"BracketLeft", K::LBracket}, {"BracketRight", K::RBracket},
        {"Semicolon", K::Semicolon}, {"Comma", K::Comma}, {"Period", K::Period}, {"Quote", K::Quote},
        {"Slash", K::Slash}, {"Backslash", K::Backslash}, {"Backquote", K::Tilde}, {"Equal", K::Equal},
        {"Minus", K::Hyphen}, {"Space", K::Space}, {"Enter", K::Enter}, {"NumpadEnter", K::Enter},
        {"Backspace", K::Backspace}, {"Tab", K::Tab}, {"PageUp", K::PageUp}, {"PageDown", K::PageDown},
        {"End", K::End}, {"Home", K::Home}, {"Insert", K::Insert}, {"Delete", K::Delete},
        {"NumpadAdd", K::Add}, {"NumpadSubtract", K::Subtract}, {"NumpadMultiply", K::Multiply},
        {"NumpadDivide", K::Divide}, {"ArrowLeft", K::Left}, {"ArrowRight", K::Right}, {"ArrowUp", K::Up},
        {"ArrowDown", K::Down}, {"Pause", K::Pause},
    };
    for (std::size_t i = 0; i < sizeof(named) / sizeof(named[0]); ++i)
        if (!std::strcmp(code, named[i].code))
            return named[i].key;
    return K::Unknown;
}

// The one character a key types, if it types one (KeyboardEvent.key is the text then).
sf::Uint32 typed(const EmscriptenKeyboardEvent& e)
{
    if (e.ctrlKey || e.metaKey)
        return 0;
    if (!std::strcmp(e.key, "Backspace")) return 8;
    if (!std::strcmp(e.key, "Tab")) return 9;
    if (!std::strcmp(e.key, "Enter")) return 13;
    const unsigned char* s = reinterpret_cast<const unsigned char*>(e.key);
    if (s[0] < 0x80) return s[1] ? 0 : s[0];
    int n = s[0] >= 0xF0 ? 4 : s[0] >= 0xE0 ? 3 : 2;
    if (std::strlen(e.key) != static_cast<std::size_t>(n)) return 0;
    sf::Uint32 c = s[0] & (0x7F >> n);
    for (int i = 1; i < n; ++i) c = (c << 6) | (s[i] & 0x3F);
    return c;
}

EM_BOOL onKey(int type, const EmscriptenKeyboardEvent* e, void*)
{
    sf::Keyboard::Key key = keyFromCode(e->code);
    bool down = type == EMSCRIPTEN_EVENT_KEYDOWN;
    if (key != sf::Keyboard::Unknown)
        keys[key] = down;
    if (!down || !e->repeat || keyRepeat)
    {
        sf::Event ev;
        ev.type = down ? sf::Event::KeyPressed : sf::Event::KeyReleased;
        ev.key.code = key;
        ev.key.alt = e->altKey;
        ev.key.control = e->ctrlKey;
        ev.key.shift = e->shiftKey;
        ev.key.system = e->metaKey;
        events.push_back(ev);
        if (down)
            if (sf::Uint32 c = typed(*e))
            {
                sf::Event text;
                text.type = sf::Event::TextEntered;
                text.text.unicode = c;
                events.push_back(text);
            }
    }
    // Keep keys the game uses from scrolling the page, but leave F5, F12 etc. to the browser.
    return key != sf::Keyboard::Unknown && !(key >= sf::Keyboard::F1 && key <= sf::Keyboard::F15);
}

// Page coordinates to the canvas's own pixels (it's scaled by CSS to fit the page).
EM_JS(void, canvasPoint, (double x, double y, int* out), {
    const c = document.querySelector('#canvas');
    const r = c.getBoundingClientRect();
    HEAP32[out >> 2] = Math.floor((x - r.left) * c.width / r.width);
    HEAP32[(out >> 2) + 1] = Math.floor((y - r.top) * c.height / r.height);
});

EM_BOOL onMouse(int type, const EmscriptenMouseEvent* e, void*)
{
    int p[2];
    canvasPoint(e->clientX, e->clientY, p);
    mouse = sf::Vector2i(p[0], p[1]);
    sf::Event ev;
    if (type == EMSCRIPTEN_EVENT_MOUSEMOVE)
    {
        ev.type = sf::Event::MouseMoved;
        ev.mouseMove.x = p[0];
        ev.mouseMove.y = p[1];
    }
    else
    {
        static const sf::Mouse::Button map[] = {sf::Mouse::Left, sf::Mouse::Middle, sf::Mouse::Right};
        if (e->button > 2)
            return false;
        bool down = type == EMSCRIPTEN_EVENT_MOUSEDOWN;
        // A release outside the canvas still counts, but only for a press that started on it.
        if (!down && !buttons[map[e->button]])
            return false;
        buttons[map[e->button]] = down;
        ev.type = down ? sf::Event::MouseButtonPressed : sf::Event::MouseButtonReleased;
        ev.mouseButton.button = map[e->button];
        ev.mouseButton.x = p[0];
        ev.mouseButton.y = p[1];
    }
    // A move replaces a move still waiting, as desktop systems do. Games that handle one
    // event per frame (Going Green) would otherwise fall ever further behind while the
    // mouse moves, since the browser sends a move about every frame.
    if (ev.type == sf::Event::MouseMoved && !events.empty() && events.back().type == sf::Event::MouseMoved)
        events.back() = ev;
    else
        events.push_back(ev);
    return type == EMSCRIPTEN_EVENT_MOUSEDOWN;
}

EM_BOOL onWheel(int, const EmscriptenWheelEvent* e, void*)
{
    int p[2];
    canvasPoint(e->mouse.clientX, e->mouse.clientY, p);
    sf::Event ev;
    ev.type = sf::Event::MouseWheelScrolled;
    ev.mouseWheelScroll.wheel = sf::Mouse::VerticalWheel;
    ev.mouseWheelScroll.delta = e->deltaY < 0 ? 1.f : e->deltaY > 0 ? -1.f : 0.f;
    ev.mouseWheelScroll.x = p[0];
    ev.mouseWheelScroll.y = p[1];
    events.push_back(ev);
    return true;
}

EM_BOOL onFocus(int type, const EmscriptenFocusEvent*, void*)
{
    sf::Event ev;
    ev.type = type == EMSCRIPTEN_EVENT_FOCUS ? sf::Event::GainedFocus : sf::Event::LostFocus;
    events.push_back(ev);
    // Keys held while focus left never send their keyup.
    if (type == EMSCRIPTEN_EVENT_BLUR)
        for (int i = 0; i < sf::Keyboard::KeyCount; ++i)
            keys[i] = false;
    return false;
}

void listen()
{
    static bool done = false;
    if (done)
        return;
    done = true;
    const char* win = EMSCRIPTEN_EVENT_TARGET_WINDOW;
    emscripten_set_keydown_callback(win, 0, true, onKey);
    emscripten_set_keyup_callback(win, 0, true, onKey);
    emscripten_set_mousedown_callback(CANVAS, 0, true, onMouse);
    emscripten_set_mouseup_callback(win, 0, true, onMouse);
    emscripten_set_mousemove_callback(win, 0, true, onMouse);
    emscripten_set_wheel_callback(CANVAS, 0, true, onWheel);
    emscripten_set_focus_callback(win, 0, true, onFocus);
    emscripten_set_blur_callback(win, 0, true, onFocus);
}

// For tests: how many events are waiting for pollEvent.
extern "C" EMSCRIPTEN_KEEPALIVE int sfml_web_pending_events() { return static_cast<int>(events.size()); }

#ifdef SFML_WEB_YIELD
// One frame: control goes back to the browser until it's ready to draw the next.
EM_ASYNC_JS(void, waitFrame, (), { await new Promise(requestAnimationFrame); });
#endif
}

namespace sf
{
namespace priv
{
void ensureContext()
{
    if (context)
        return;
    EmscriptenWebGLContextAttributes attrs;
    emscripten_webgl_init_context_attributes(&attrs);
    attrs.majorVersion = 2;
    attrs.alpha = false;
    attrs.depth = false;
    attrs.stencil = false;
    attrs.antialias = false;
    context = emscripten_webgl_create_context(CANVAS, &attrs);
    if (context <= 0)
        err() << "WebGL 2 is not available" << std::endl;
    else
        emscripten_webgl_make_context_current(context);
}
}

GlResource::GlResource() {}
GlResource::~GlResource() {}
void GlResource::registerContextDestroyCallback(ContextDestroyCallback, void*) {}
GlResource::TransientContextLock::TransientContextLock() {}
GlResource::TransientContextLock::~TransientContextLock() {}

Window::Window() : m_impl(0), m_context(0), m_frameTimeLimit(Time::Zero), m_size(0, 0) {}

Window::Window(VideoMode mode, const String& title, Uint32 style, const ContextSettings& settings) :
m_impl(0), m_context(0), m_frameTimeLimit(Time::Zero), m_size(0, 0)
{
    Window::create(mode, title, style, settings);
}

Window::~Window() {}

void Window::create(VideoMode mode, const String&, Uint32 style, const ContextSettings&)
{
    priv::ensureContext();
    listen();
    // In fullscreen the canvas keeps its size and the browser scales it up.
    if (style & Style::Fullscreen)
        emscripten_request_fullscreen(CANVAS, true);
    else if (m_impl)
        emscripten_exit_fullscreen();
    emscripten_set_canvas_element_size(CANVAS, static_cast<int>(mode.width), static_cast<int>(mode.height));
    m_size = Vector2u(mode.width, mode.height);
    m_impl = reinterpret_cast<priv::WindowImpl*>(1); // open
    initialize();
}

void Window::create(WindowHandle, const ContextSettings&) {}
// A page can't close itself; it tells the page's script, which decides what closing means.
void Window::close()
{
    if (!m_impl)
        return;
    m_impl = 0;
    EM_ASM({ if (Module.onWindowClosed) Module.onWindowClosed(); });
}
bool Window::isOpen() const { return m_impl != 0; }

const ContextSettings& Window::getSettings() const
{
    static const ContextSettings settings;
    return settings;
}

bool Window::pollEvent(Event& event)
{
    if (events.empty())
        return false;
    event = events.front();
    events.pop_front();
    return filterEvent(event);
}

bool Window::waitEvent(Event& event)
{
    while (!pollEvent(event))
        display();
    return true;
}

Vector2i Window::getPosition() const { return Vector2i(0, 0); }
void Window::setPosition(const Vector2i&) {}
Vector2u Window::getSize() const { return m_size; }

void Window::setSize(const Vector2u& size)
{
    emscripten_set_canvas_element_size(CANVAS, static_cast<int>(size.x), static_cast<int>(size.y));
    m_size = size;
    onResize();
}

void Window::setTitle(const String&) {}
void Window::setIcon(unsigned int, unsigned int, const Uint8*) {}
void Window::setVisible(bool) {}
void Window::setVerticalSyncEnabled(bool) {}
void Window::setMouseCursorVisible(bool visible)
{
    EM_ASM({ document.querySelector('#canvas').style.cursor = $0 ? '' : 'none'; }, visible);
}
void Window::setMouseCursorGrabbed(bool) {}
void Window::setKeyRepeatEnabled(bool enabled) { keyRepeat = enabled; }
void Window::setFramerateLimit(unsigned int) {}
void Window::setJoystickThreshold(float) {}
bool Window::setActive(bool) const { return true; }
void Window::requestFocus() {}
bool Window::hasFocus() const { return true; }

// The browser shows what was drawn once control returns to it: with Asyncify that's
// here, otherwise at the end of the emscripten_set_main_loop callback.
void Window::display()
{
    priv::runFrameHooks();
#ifdef SFML_WEB_YIELD
    waitFrame();
#endif
}

WindowHandle Window::getSystemHandle() const { return 0; }
void Window::onCreate() {}
void Window::onResize() {}

bool Window::filterEvent(const Event& event)
{
    if (event.type == Event::Resized)
    {
        m_size = Vector2u(event.size.width, event.size.height);
        onResize();
    }
    return true;
}

void Window::initialize()
{
    m_clock.restart();
    onCreate();
}

bool Keyboard::isKeyPressed(Key key) { return key >= 0 && key < KeyCount && keys[key]; }
void Keyboard::setVirtualKeyboardVisible(bool) {}

bool Mouse::isButtonPressed(Button button) { return buttons[button]; }
Vector2i Mouse::getPosition() { return mouse; }
Vector2i Mouse::getPosition(const Window&) { return mouse; }
void Mouse::setPosition(const Vector2i&) {}
void Mouse::setPosition(const Vector2i&, const Window&) {}
}
