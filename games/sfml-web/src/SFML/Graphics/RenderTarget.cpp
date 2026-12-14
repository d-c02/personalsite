// sfml-web: sf::RenderTarget on WebGL 2. SFML 2.5 draws with OpenGL's fixed-function
// pipeline, which WebGL doesn't have, so every draw goes through a shader program here.
#include <SFML/Graphics/RenderTarget.hpp>
#include <SFML/Graphics/Drawable.hpp>
#include <SFML/Graphics/Shader.hpp>
#include <SFML/Graphics/Texture.hpp>
#include <SFML/Graphics/VertexBuffer.hpp>
#include <SFML/Graphics/Gl.hpp>
#include <SFML/System/Web.hpp>
#include <SFML/System/Err.hpp>
#include <map>
#include <vector>

namespace
{
struct Locations { GLint transform, texScale; };

GLuint defaultProgram = 0, buffer = 0, white = 0;
std::map<GLuint, Locations> locations;
std::vector<sf::Vertex> quads;

const char* const DEFAULT_FRAGMENT =
    "precision mediump float;\n"
    "uniform sampler2D u_texture;\n"
    "varying vec4 v_color;\n"
    "varying vec2 v_texCoord;\n"
    "void main() { gl_FragColor = texture2D(u_texture, v_texCoord) * v_color; }\n";

void setup()
{
    static bool done = false;
    if (done)
        return;
    done = true;
    sf::priv::ensureContext();
    defaultProgram = sf::priv::linkProgram(DEFAULT_FRAGMENT);
    glGenBuffers(1, &buffer);
    // Untextured draws sample this, so one program does both.
    const sf::Uint8 pixel[] = {255, 255, 255, 255};
    glGenTextures(1, &white);
    glBindTexture(GL_TEXTURE_2D, white);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, pixel);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
}

const Locations& locationsOf(GLuint program)
{
    std::map<GLuint, Locations>::iterator it = locations.find(program);
    if (it == locations.end())
    {
        Locations l = {glGetUniformLocation(program, "u_transform"), glGetUniformLocation(program, "u_texScale")};
        it = locations.insert(std::make_pair(program, l)).first;
    }
    return it->second;
}

GLenum factor(sf::BlendMode::Factor f)
{
    switch (f)
    {
        case sf::BlendMode::Zero:             return GL_ZERO;
        case sf::BlendMode::One:              return GL_ONE;
        case sf::BlendMode::SrcColor:         return GL_SRC_COLOR;
        case sf::BlendMode::OneMinusSrcColor: return GL_ONE_MINUS_SRC_COLOR;
        case sf::BlendMode::DstColor:         return GL_DST_COLOR;
        case sf::BlendMode::OneMinusDstColor: return GL_ONE_MINUS_DST_COLOR;
        case sf::BlendMode::SrcAlpha:         return GL_SRC_ALPHA;
        case sf::BlendMode::OneMinusSrcAlpha: return GL_ONE_MINUS_SRC_ALPHA;
        case sf::BlendMode::DstAlpha:         return GL_DST_ALPHA;
        case sf::BlendMode::OneMinusDstAlpha: return GL_ONE_MINUS_DST_ALPHA;
    }
    return GL_ZERO;
}

GLenum equation(sf::BlendMode::Equation e)
{
    switch (e)
    {
        case sf::BlendMode::Add:             return GL_FUNC_ADD;
        case sf::BlendMode::Subtract:        return GL_FUNC_SUBTRACT;
        case sf::BlendMode::ReverseSubtract: return GL_FUNC_REVERSE_SUBTRACT;
    }
    return GL_FUNC_ADD;
}
}

namespace sf
{
RenderTarget::RenderTarget() : m_defaultView(), m_view(), m_cache(), m_id(0) {}
RenderTarget::~RenderTarget() {}

void RenderTarget::clear(const Color& color)
{
    setup();
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    applyCurrentView();
    glClearColor(color.r / 255.f, color.g / 255.f, color.b / 255.f, color.a / 255.f);
    glClear(GL_COLOR_BUFFER_BIT);
}

void RenderTarget::setView(const View& view) { m_view = view; }
const View& RenderTarget::getView() const { return m_view; }
const View& RenderTarget::getDefaultView() const { return m_defaultView; }

IntRect RenderTarget::getViewport(const View& view) const
{
    float width = static_cast<float>(getSize().x);
    float height = static_cast<float>(getSize().y);
    const FloatRect& viewport = view.getViewport();
    return IntRect(static_cast<int>(0.5f + width * viewport.left), static_cast<int>(0.5f + height * viewport.top),
                   static_cast<int>(0.5f + width * viewport.width), static_cast<int>(0.5f + height * viewport.height));
}

Vector2f RenderTarget::mapPixelToCoords(const Vector2i& point) const { return mapPixelToCoords(point, getView()); }

Vector2f RenderTarget::mapPixelToCoords(const Vector2i& point, const View& view) const
{
    IntRect viewport = getViewport(view);
    Vector2f normalized;
    normalized.x = -1.f + 2.f * (point.x - viewport.left) / viewport.width;
    normalized.y = 1.f - 2.f * (point.y - viewport.top) / viewport.height;
    return view.getInverseTransform().transformPoint(normalized);
}

Vector2i RenderTarget::mapCoordsToPixel(const Vector2f& point) const { return mapCoordsToPixel(point, getView()); }

Vector2i RenderTarget::mapCoordsToPixel(const Vector2f& point, const View& view) const
{
    Vector2f normalized = view.getTransform().transformPoint(point);
    IntRect viewport = getViewport(view);
    Vector2i pixel;
    pixel.x = static_cast<int>((normalized.x + 1.f) / 2.f * viewport.width + viewport.left);
    pixel.y = static_cast<int>((-normalized.y + 1.f) / 2.f * viewport.height + viewport.top);
    return pixel;
}

void RenderTarget::draw(const Drawable& drawable, const RenderStates& states) { drawable.draw(*this, states); }

void RenderTarget::draw(const Vertex* vertices, std::size_t vertexCount, PrimitiveType type, const RenderStates& states)
{
    if (!vertices || !vertexCount)
        return;
    setup();

    // WebGL has no quads: two triangles each.
    if (type == Quads)
    {
        quads.clear();
        for (std::size_t i = 0; i + 3 < vertexCount; i += 4)
        {
            const Vertex* q = vertices + i;
            quads.push_back(q[0]); quads.push_back(q[1]); quads.push_back(q[2]);
            quads.push_back(q[0]); quads.push_back(q[2]); quads.push_back(q[3]);
        }
        if (quads.empty())
            return;
        vertices = &quads[0];
        vertexCount = quads.size();
        type = Triangles;
    }

    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    applyCurrentView();
    applyBlendMode(states.blendMode);

    GLuint program = states.shader ? states.shader->getNativeHandle() : defaultProgram;
    if (!program)
        return;
    glUseProgram(program);
    const Locations& l = locationsOf(program);
    Transform transform = m_view.getTransform() * states.transform;
    glUniformMatrix4fv(l.transform, 1, GL_FALSE, transform.getMatrix());
    const Texture* texture = states.texture;
    glUniform2f(l.texScale, texture ? 1.f / texture->m_actualSize.x : 1.f, texture ? 1.f / texture->m_actualSize.y : 1.f);

    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, texture && texture->m_texture ? texture->m_texture : white);
    if (states.shader)
        Shader::bind(states.shader); // its own textures, on units 1 and up
    else
        glUniform1i(glGetUniformLocation(program, "u_texture"), 0);

    glBindBuffer(GL_ARRAY_BUFFER, buffer);
    glBufferData(GL_ARRAY_BUFFER, vertexCount * sizeof(Vertex), vertices, GL_STREAM_DRAW);
    glEnableVertexAttribArray(priv::PositionAttrib);
    glEnableVertexAttribArray(priv::ColorAttrib);
    glEnableVertexAttribArray(priv::TexCoordAttrib);
    glVertexAttribPointer(priv::PositionAttrib, 2, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(0));
    glVertexAttribPointer(priv::ColorAttrib, 4, GL_UNSIGNED_BYTE, GL_TRUE, sizeof(Vertex), reinterpret_cast<void*>(8));
    glVertexAttribPointer(priv::TexCoordAttrib, 2, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(12));

    static const GLenum modes[] = {GL_POINTS, GL_LINES, GL_LINE_STRIP, GL_TRIANGLES, GL_TRIANGLE_STRIP, GL_TRIANGLE_FAN};
    glDrawArrays(modes[type], 0, static_cast<GLsizei>(vertexCount));
}

bool RenderTarget::setActive(bool) { return true; }
void RenderTarget::pushGLStates() {}
void RenderTarget::popGLStates() {}
void RenderTarget::resetGLStates() {}

void RenderTarget::initialize()
{
    m_defaultView.reset(FloatRect(0, 0, static_cast<float>(getSize().x), static_cast<float>(getSize().y)));
    m_view = m_defaultView;
}

void RenderTarget::applyCurrentView()
{
    // GL counts viewport rows from the bottom.
    IntRect viewport = getViewport(m_view);
    int top = static_cast<int>(getSize().y) - (viewport.top + viewport.height);
    glViewport(viewport.left, top, viewport.width, viewport.height);
}

void RenderTarget::applyBlendMode(const BlendMode& mode)
{
    glEnable(GL_BLEND);
    glBlendFuncSeparate(factor(mode.colorSrcFactor), factor(mode.colorDstFactor),
                        factor(mode.alphaSrcFactor), factor(mode.alphaDstFactor));
    glBlendEquationSeparate(equation(mode.colorEquation), equation(mode.alphaEquation));
}

namespace priv
{
const char* vertexShaderSource()
{
    return "attribute vec2 a_position;\n"
           "attribute vec4 a_color;\n"
           "attribute vec2 a_texCoord;\n"
           "uniform mat4 u_transform;\n"
           "uniform vec2 u_texScale;\n"
           "varying vec4 v_color;\n"
           "varying vec2 v_texCoord;\n"
           "void main() {\n"
           "  gl_Position = u_transform * vec4(a_position, 0.0, 1.0);\n"
           "  gl_PointSize = 1.0;\n"
           "  v_color = a_color;\n"
           "  v_texCoord = a_texCoord * u_texScale;\n"
           "}\n";
}

namespace
{
GLuint compile(GLenum type, const char* source)
{
    GLuint shader = glCreateShader(type);
    glShaderSource(shader, 1, &source, 0);
    glCompileShader(shader);
    GLint ok = 0;
    glGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
    if (!ok)
    {
        char log[1024];
        glGetShaderInfoLog(shader, sizeof(log), 0, log);
        err() << "Failed to compile shader:\n" << log << "\n" << source << std::endl;
        glDeleteShader(shader);
        return 0;
    }
    return shader;
}
}

GLuint linkProgram(const std::string& fragmentSource)
{
    setup();
    GLuint vertex = compile(GL_VERTEX_SHADER, vertexShaderSource());
    GLuint fragment = compile(GL_FRAGMENT_SHADER, fragmentSource.c_str());
    if (!vertex || !fragment)
        return 0;
    GLuint program = glCreateProgram();
    glAttachShader(program, vertex);
    glAttachShader(program, fragment);
    glBindAttribLocation(program, PositionAttrib, "a_position");
    glBindAttribLocation(program, ColorAttrib, "a_color");
    glBindAttribLocation(program, TexCoordAttrib, "a_texCoord");
    glLinkProgram(program);
    glDeleteShader(vertex);
    glDeleteShader(fragment);
    GLint ok = 0;
    glGetProgramiv(program, GL_LINK_STATUS, &ok);
    if (!ok)
    {
        char log[1024];
        glGetProgramInfoLog(program, sizeof(log), 0, log);
        err() << "Failed to link shader:\n" << log << std::endl;
        glDeleteProgram(program);
        return 0;
    }
    return program;
}
}
}
