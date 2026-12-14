// sfml-web: sf::Texture on WebGL 2. Same behaviour as SFML 2.5's, minus sRGB.
#include <SFML/Graphics/Texture.hpp>
#include <SFML/Graphics/Image.hpp>
#include <SFML/System/Web.hpp>
#include <SFML/System/Err.hpp>
#include <GLES3/gl3.h>
#include <algorithm>

namespace
{
void applyParameters(unsigned int texture, bool smooth, bool repeated, bool mipmap)
{
    glBindTexture(GL_TEXTURE_2D, texture);
    GLint wrap = repeated ? GL_REPEAT : GL_CLAMP_TO_EDGE;
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, wrap);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, wrap);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, smooth ? GL_LINEAR : GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER,
                    mipmap ? (smooth ? GL_LINEAR_MIPMAP_LINEAR : GL_NEAREST_MIPMAP_LINEAR) : (smooth ? GL_LINEAR : GL_NEAREST));
}
}

namespace sf
{
Texture::Texture() :
m_size(0, 0), m_actualSize(0, 0), m_texture(0), m_isSmooth(false), m_sRgb(false), m_isRepeated(false),
m_pixelsFlipped(false), m_fboAttachment(false), m_hasMipmap(false), m_cacheId(0)
{
}

Texture::Texture(const Texture& copy) :
m_size(0, 0), m_actualSize(0, 0), m_texture(0), m_isSmooth(copy.m_isSmooth), m_sRgb(false),
m_isRepeated(copy.m_isRepeated), m_pixelsFlipped(false), m_fboAttachment(false), m_hasMipmap(false), m_cacheId(0)
{
    if (copy.m_texture && create(copy.m_size.x, copy.m_size.y))
        update(copy);
}

Texture::~Texture()
{
    if (m_texture)
    {
        GLuint t = m_texture;
        glDeleteTextures(1, &t);
    }
}

bool Texture::create(unsigned int width, unsigned int height)
{
    if (!width || !height)
    {
        err() << "Failed to create texture, invalid size (" << width << "x" << height << ")" << std::endl;
        return false;
    }
    priv::ensureContext();
    if (width > getMaximumSize() || height > getMaximumSize())
    {
        err() << "Failed to create texture, its size is too big (" << width << "x" << height << ")" << std::endl;
        return false;
    }
    m_size = m_actualSize = Vector2u(width, height);
    m_pixelsFlipped = false;
    m_hasMipmap = false;
    if (!m_texture)
    {
        GLuint t;
        glGenTextures(1, &t);
        m_texture = t;
    }
    glBindTexture(GL_TEXTURE_2D, m_texture);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, width, height, 0, GL_RGBA, GL_UNSIGNED_BYTE, 0);
    applyParameters(m_texture, m_isSmooth, m_isRepeated, false);
    return true;
}

bool Texture::loadFromFile(const std::string& filename, const IntRect& area)
{
    Image image;
    return image.loadFromFile(filename) && loadFromImage(image, area);
}

bool Texture::loadFromMemory(const void* data, std::size_t size, const IntRect& area)
{
    Image image;
    return image.loadFromMemory(data, size) && loadFromImage(image, area);
}

bool Texture::loadFromStream(InputStream& stream, const IntRect& area)
{
    Image image;
    return image.loadFromStream(stream) && loadFromImage(image, area);
}

bool Texture::loadFromImage(const Image& image, const IntRect& area)
{
    int width = static_cast<int>(image.getSize().x);
    int height = static_cast<int>(image.getSize().y);

    if (area.width == 0 || area.height == 0 ||
        (area.left <= 0 && area.top <= 0 && area.width >= width && area.height >= height))
    {
        if (!create(width, height))
            return false;
        update(image);
        return true;
    }

    IntRect r = area;
    if (r.left < 0) r.left = 0;
    if (r.top < 0) r.top = 0;
    if (r.left + r.width > width) r.width = width - r.left;
    if (r.top + r.height > height) r.height = height - r.top;
    if (!create(r.width, r.height))
        return false;
    glPixelStorei(GL_UNPACK_ROW_LENGTH, width);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, r.width, r.height, GL_RGBA, GL_UNSIGNED_BYTE,
                    image.getPixelsPtr() + 4 * (r.left + width * r.top));
    glPixelStorei(GL_UNPACK_ROW_LENGTH, 0);
    return true;
}

Vector2u Texture::getSize() const { return m_size; }

Image Texture::copyToImage() const
{
    Image image;
    if (!m_texture)
        return image;
    std::vector<Uint8> pixels(m_size.x * m_size.y * 4);
    GLuint fbo;
    glGenFramebuffers(1, &fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_texture, 0);
    glReadPixels(0, 0, m_size.x, m_size.y, GL_RGBA, GL_UNSIGNED_BYTE, &pixels[0]);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    glDeleteFramebuffers(1, &fbo);
    image.create(m_size.x, m_size.y, &pixels[0]);
    return image;
}

void Texture::update(const Uint8* pixels) { update(pixels, m_size.x, m_size.y, 0, 0); }

void Texture::update(const Uint8* pixels, unsigned int width, unsigned int height, unsigned int x, unsigned int y)
{
    if (!pixels || !m_texture)
        return;
    glBindTexture(GL_TEXTURE_2D, m_texture);
    glTexSubImage2D(GL_TEXTURE_2D, 0, x, y, width, height, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
    m_hasMipmap = false;
    applyParameters(m_texture, m_isSmooth, m_isRepeated, false);
}

void Texture::update(const Texture& texture) { update(texture, 0, 0); }

void Texture::update(const Texture& texture, unsigned int x, unsigned int y)
{
    update(texture.copyToImage(), x, y);
}

void Texture::update(const Image& image) { update(image.getPixelsPtr(), image.getSize().x, image.getSize().y, 0, 0); }

void Texture::update(const Image& image, unsigned int x, unsigned int y)
{
    update(image.getPixelsPtr(), image.getSize().x, image.getSize().y, x, y);
}

void Texture::setSmooth(bool smooth)
{
    m_isSmooth = smooth;
    if (m_texture)
        applyParameters(m_texture, m_isSmooth, m_isRepeated, m_hasMipmap);
}

bool Texture::isSmooth() const { return m_isSmooth; }
void Texture::setSrgb(bool) {}
bool Texture::isSrgb() const { return false; }

void Texture::setRepeated(bool repeated)
{
    m_isRepeated = repeated;
    if (m_texture)
        applyParameters(m_texture, m_isSmooth, m_isRepeated, m_hasMipmap);
}

bool Texture::isRepeated() const { return m_isRepeated; }

bool Texture::generateMipmap()
{
    if (!m_texture)
        return false;
    glBindTexture(GL_TEXTURE_2D, m_texture);
    glGenerateMipmap(GL_TEXTURE_2D);
    m_hasMipmap = true;
    applyParameters(m_texture, m_isSmooth, m_isRepeated, true);
    return true;
}

void Texture::invalidateMipmap()
{
    m_hasMipmap = false;
    if (m_texture)
        applyParameters(m_texture, m_isSmooth, m_isRepeated, false);
}

Texture& Texture::operator=(const Texture& right)
{
    Texture temp(right);
    swap(temp);
    return *this;
}

void Texture::swap(Texture& right)
{
    std::swap(m_size, right.m_size);
    std::swap(m_actualSize, right.m_actualSize);
    std::swap(m_texture, right.m_texture);
    std::swap(m_isSmooth, right.m_isSmooth);
    std::swap(m_isRepeated, right.m_isRepeated);
    std::swap(m_pixelsFlipped, right.m_pixelsFlipped);
    std::swap(m_hasMipmap, right.m_hasMipmap);
}

unsigned int Texture::getNativeHandle() const { return m_texture; }

// Texture coordinates are scaled in the vertex shader (see RenderTarget.cpp), so this only binds.
void Texture::bind(const Texture* texture, CoordinateType)
{
    glBindTexture(GL_TEXTURE_2D, texture ? texture->m_texture : 0);
}

unsigned int Texture::getMaximumSize()
{
    priv::ensureContext();
    GLint size = 0;
    glGetIntegerv(GL_MAX_TEXTURE_SIZE, &size);
    return size > 0 ? static_cast<unsigned int>(size) : 4096;
}

unsigned int Texture::getValidSize(unsigned int size) { return size; }
}
