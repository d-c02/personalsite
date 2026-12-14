// sfml-web: the browser-side state the modules share. Not part of SFML's API.
#ifndef SFML_WEB_HPP
#define SFML_WEB_HPP

namespace sf
{
namespace priv
{
// Called on every display() and sleep(), in place of SFML's background threads.
void addFrameHook(void (*hook)());
void runFrameHooks();

// The WebGL 2 context on #canvas, made the first time anything needs GL
// (a texture can be loaded before the window exists).
void ensureContext();
}
}

#endif
