// Force-included into the games' sources (see build.py): what MSVC provides that
// clang/Emscripten doesn't, so the games build unchanged.
#pragma once
#include <cmath>     // MSVC's <string>, <iostream> etc. pull these in implicitly
#include <algorithm>
#include <memory>
#include <string>
#include <cstdio>

// MSVC's bounds-checked sprintf, the overload that takes the buffer as an array.
template <std::size_t N, typename... Args>
int sprintf_s(char (&buffer)[N], const char* format, Args... args)
{
    return std::snprintf(buffer, N, format, args...);
}
