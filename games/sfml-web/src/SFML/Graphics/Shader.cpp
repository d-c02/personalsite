// sfml-web: sf::Shader on WebGL 2. Fragment shaders only. Desktop GLSL written for
// SFML 2.5 is rewritten into GLSL ES as it loads (see translate()).
#include <SFML/Graphics/Shader.hpp>
#include <SFML/Graphics/Texture.hpp>
#include <SFML/Graphics/Transform.hpp>
#include <SFML/Graphics/Color.hpp>
#include <SFML/Graphics/Gl.hpp>
#include <SFML/System/InputStream.hpp>
#include <SFML/System/Err.hpp>
#include <fstream>
#include <iterator>
#include <regex>

namespace
{
// SFML 2.5 shaders read the fixed-function pipeline's built-ins and may use C-style float
// suffixes (1.0f), which desktop drivers accept and GLSL ES doesn't.
std::string translate(const std::string& source)
{
    std::string s = std::regex_replace(source, std::regex("gl_TexCoord\\s*\\[\\s*0\\s*\\]"), "vec4(v_texCoord, 0.0, 1.0)");
    s = std::regex_replace(s, std::regex("\\bgl_Color\\b"), "v_color");
    s = std::regex_replace(s, std::regex("\\b(\\d+\\.\\d*|\\.\\d+|\\d+\\.?\\d*[eE][-+]?\\d+)[fF]\\b"), "$1");
    s = std::regex_replace(s, std::regex("#version[^\\n]*\\n"), "");
    return "precision mediump float;\nvarying vec4 v_color;\nvarying vec2 v_texCoord;\n" + s;
}

bool read(const std::string& filename, std::string& out)
{
    std::ifstream file(filename.c_str(), std::ios_base::binary);
    if (!file)
    {
        sf::err() << "Failed to open shader file \"" << filename << "\"" << std::endl;
        return false;
    }
    out.assign(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
    return true;
}

bool read(sf::InputStream& stream, std::string& out)
{
    sf::Int64 size = stream.getSize();
    if (size <= 0)
        return false;
    out.resize(static_cast<std::size_t>(size));
    stream.seek(0);
    return stream.read(&out[0], size) == size;
}

bool unsupported()
{
    sf::err() << "sfml-web supports fragment shaders only" << std::endl;
    return false;
}
}

namespace sf
{
Shader::CurrentTextureType Shader::CurrentTexture;

Shader::Shader() : m_shaderProgram(0), m_currentTexture(-1), m_textures(), m_uniforms() {}

Shader::~Shader()
{
    if (m_shaderProgram)
        glDeleteProgram(m_shaderProgram);
}

bool Shader::loadFromFile(const std::string& filename, Type type)
{
    std::string source;
    return read(filename, source) && loadFromMemory(source, type);
}

bool Shader::loadFromFile(const std::string&, const std::string&) { return unsupported(); }
bool Shader::loadFromFile(const std::string&, const std::string&, const std::string&) { return unsupported(); }

bool Shader::loadFromMemory(const std::string& shader, Type type)
{
    if (type != Fragment)
        return unsupported();
    return compile(0, 0, shader.c_str());
}

bool Shader::loadFromMemory(const std::string&, const std::string&) { return unsupported(); }
bool Shader::loadFromMemory(const std::string&, const std::string&, const std::string&) { return unsupported(); }

bool Shader::loadFromStream(InputStream& stream, Type type)
{
    std::string source;
    return read(stream, source) && loadFromMemory(source, type);
}

bool Shader::loadFromStream(InputStream&, InputStream&) { return unsupported(); }
bool Shader::loadFromStream(InputStream&, InputStream&, InputStream&) { return unsupported(); }

bool Shader::compile(const char*, const char*, const char* fragmentShaderCode)
{
    if (m_shaderProgram)
        glDeleteProgram(m_shaderProgram);
    m_currentTexture = -1;
    m_textures.clear();
    m_uniforms.clear();
    m_shaderProgram = priv::linkProgram(translate(fragmentShaderCode));
    return m_shaderProgram != 0;
}

#define SFML_WEB_UNIFORM(Args, Call)                     \
    void Shader::setUniform(const std::string& name, Args) \
    {                                                    \
        if (!m_shaderProgram) return;                    \
        glUseProgram(m_shaderProgram);                   \
        GLint location = getUniformLocation(name);       \
        if (location != -1) Call;                        \
    }

SFML_WEB_UNIFORM(float x, glUniform1f(location, x))
SFML_WEB_UNIFORM(const Glsl::Vec2& v, glUniform2f(location, v.x, v.y))
SFML_WEB_UNIFORM(const Glsl::Vec3& v, glUniform3f(location, v.x, v.y, v.z))
SFML_WEB_UNIFORM(const Glsl::Vec4& v, glUniform4f(location, v.x, v.y, v.z, v.w))
SFML_WEB_UNIFORM(int x, glUniform1i(location, x))
SFML_WEB_UNIFORM(const Glsl::Ivec2& v, glUniform2i(location, v.x, v.y))
SFML_WEB_UNIFORM(const Glsl::Ivec3& v, glUniform3i(location, v.x, v.y, v.z))
SFML_WEB_UNIFORM(const Glsl::Ivec4& v, glUniform4i(location, v.x, v.y, v.z, v.w))
SFML_WEB_UNIFORM(bool x, glUniform1i(location, x))
SFML_WEB_UNIFORM(const Glsl::Bvec2& v, glUniform2i(location, v.x, v.y))
SFML_WEB_UNIFORM(const Glsl::Bvec3& v, glUniform3i(location, v.x, v.y, v.z))
SFML_WEB_UNIFORM(const Glsl::Bvec4& v, glUniform4i(location, v.x, v.y, v.z, v.w))
SFML_WEB_UNIFORM(const Glsl::Mat3& m, glUniformMatrix3fv(location, 1, GL_FALSE, m.array))
SFML_WEB_UNIFORM(const Glsl::Mat4& m, glUniformMatrix4fv(location, 1, GL_FALSE, m.array))

#undef SFML_WEB_UNIFORM

void Shader::setUniform(const std::string& name, const Texture& texture)
{
    if (!m_shaderProgram)
        return;
    GLint location = getUniformLocation(name);
    if (location != -1)
        m_textures[location] = &texture;
}

void Shader::setUniform(const std::string& name, CurrentTextureType)
{
    if (m_shaderProgram)
        m_currentTexture = getUniformLocation(name);
}

void Shader::setUniformArray(const std::string& name, const float* a, std::size_t n)
{
    glUseProgram(m_shaderProgram);
    glUniform1fv(getUniformLocation(name), static_cast<GLsizei>(n), a);
}

void Shader::setUniformArray(const std::string& name, const Glsl::Vec2* a, std::size_t n)
{
    glUseProgram(m_shaderProgram);
    glUniform2fv(getUniformLocation(name), static_cast<GLsizei>(n), &a[0].x);
}

void Shader::setUniformArray(const std::string& name, const Glsl::Vec3* a, std::size_t n)
{
    glUseProgram(m_shaderProgram);
    glUniform3fv(getUniformLocation(name), static_cast<GLsizei>(n), &a[0].x);
}

void Shader::setUniformArray(const std::string& name, const Glsl::Vec4* a, std::size_t n)
{
    glUseProgram(m_shaderProgram);
    glUniform4fv(getUniformLocation(name), static_cast<GLsizei>(n), &a[0].x);
}

void Shader::setUniformArray(const std::string& name, const Glsl::Mat3* a, std::size_t n)
{
    glUseProgram(m_shaderProgram);
    glUniformMatrix3fv(getUniformLocation(name), static_cast<GLsizei>(n), GL_FALSE, a[0].array);
}

void Shader::setUniformArray(const std::string& name, const Glsl::Mat4* a, std::size_t n)
{
    glUseProgram(m_shaderProgram);
    glUniformMatrix4fv(getUniformLocation(name), static_cast<GLsizei>(n), GL_FALSE, a[0].array);
}

// SFML 2.5's deprecated names for setUniform.
void Shader::setParameter(const std::string& name, float x) { setUniform(name, x); }
void Shader::setParameter(const std::string& name, float x, float y) { setUniform(name, Glsl::Vec2(x, y)); }
void Shader::setParameter(const std::string& name, float x, float y, float z) { setUniform(name, Glsl::Vec3(x, y, z)); }
void Shader::setParameter(const std::string& name, float x, float y, float z, float w) { setUniform(name, Glsl::Vec4(x, y, z, w)); }
void Shader::setParameter(const std::string& name, const Vector2f& v) { setUniform(name, v); }
void Shader::setParameter(const std::string& name, const Vector3f& v) { setUniform(name, v); }
void Shader::setParameter(const std::string& name, const Color& c) { setUniform(name, Glsl::Vec4(c)); }
void Shader::setParameter(const std::string& name, const Transform& t) { setUniform(name, Glsl::Mat4(t)); }
void Shader::setParameter(const std::string& name, const Texture& t) { setUniform(name, t); }
void Shader::setParameter(const std::string& name, CurrentTextureType c) { setUniform(name, c); }

unsigned int Shader::getNativeHandle() const { return m_shaderProgram; }

// Called by RenderTarget with the program in use and the drawn texture on unit 0.
void Shader::bind(const Shader* shader)
{
    if (!shader || !shader->m_shaderProgram)
    {
        glUseProgram(0);
        return;
    }
    glUseProgram(shader->m_shaderProgram);
    shader->bindTextures();
    if (shader->m_currentTexture != -1)
        glUniform1i(shader->m_currentTexture, 0);
}

bool Shader::isAvailable() { return true; }
bool Shader::isGeometryAvailable() { return false; }

void Shader::bindTextures() const
{
    GLint unit = 1;
    for (TextureTable::const_iterator it = m_textures.begin(); it != m_textures.end(); ++it, ++unit)
    {
        glUniform1i(it->first, unit);
        glActiveTexture(GL_TEXTURE0 + unit);
        Texture::bind(it->second);
    }
    glActiveTexture(GL_TEXTURE0);
}

int Shader::getUniformLocation(const std::string& name)
{
    UniformTable::const_iterator it = m_uniforms.find(name);
    if (it != m_uniforms.end())
        return it->second;
    int location = glGetUniformLocation(m_shaderProgram, name.c_str());
    m_uniforms.insert(std::make_pair(name, location));
    return location;
}
}
