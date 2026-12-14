// sfml-web: what RenderTarget.cpp and Shader.cpp share. Not part of SFML's API.
#ifndef SFML_WEB_GL_HPP
#define SFML_WEB_GL_HPP

#include <GLES3/gl3.h>
#include <string>

namespace sf
{
namespace priv
{
// Vertex attributes, bound to these locations in every program.
enum { PositionAttrib = 0, ColorAttrib = 1, TexCoordAttrib = 2 };

// The vertex shader every program uses: SFML 2.5's fixed-function pipeline, in GLSL ES.
// Fragment shaders read v_color and v_texCoord (already normalised).
const char* vertexShaderSource();

// Compiles and links with vertexShaderSource(); 0 on failure (logged to sf::err()).
GLuint linkProgram(const std::string& fragmentSource);
}
}

#endif
