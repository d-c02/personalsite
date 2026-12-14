// sfml-web: timing, sleep, frame hooks, and the no-op thread primitives
// (builds are single-threaded; see SoundStream.cpp for the one thread SFML used).
#include <SFML/System/Web.hpp>
#include <SFML/System/Clock.hpp>
#include <SFML/System/Sleep.hpp>
#include <SFML/System/Mutex.hpp>
#include <SFML/System/Thread.hpp>
#include <emscripten.h>
#include <vector>

namespace
{
std::vector<void (*)()>& hooks()
{
    static std::vector<void (*)()> list;
    return list;
}

sf::Time now() { return sf::microseconds(static_cast<sf::Int64>(emscripten_get_now() * 1000.0)); }
}

namespace sf
{
namespace priv
{
void addFrameHook(void (*hook)()) { hooks().push_back(hook); }
void runFrameHooks()
{
    for (std::size_t i = 0; i < hooks().size(); ++i)
        hooks()[i]();
}
}

Clock::Clock() : m_startTime(now()) {}
Time Clock::getElapsedTime() const { return now() - m_startTime; }
Time Clock::restart()
{
    Time t = now();
    Time elapsed = t - m_startTime;
    m_startTime = t;
    return elapsed;
}

// With Asyncify (SFML_WEB_YIELD) a sleep hands control back to the browser,
// so audio and input keep going. Without it, a sleep can only return.
void sleep(Time duration)
{
    priv::runFrameHooks();
#ifdef SFML_WEB_YIELD
    emscripten_sleep(static_cast<unsigned int>(duration.asMilliseconds()));
#else
    (void)duration;
#endif
}

Mutex::Mutex() : m_mutexImpl(0) {}
Mutex::~Mutex() {}
void Mutex::lock() {}
void Mutex::unlock() {}

Thread::~Thread() { delete m_entryPoint; }
void Thread::launch() { m_entryPoint->run(); }
void Thread::wait() {}
void Thread::terminate() {}
void Thread::run() { m_entryPoint->run(); }
}
