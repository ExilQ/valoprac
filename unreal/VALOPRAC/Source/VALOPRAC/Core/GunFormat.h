#pragma once
// 13.14: the `.vgun` gun file written by scripts/export-unreal-weapons.mjs (portable, no Unreal types).
//
//   "VGUN" | u32 version | u32 header bytes | JSON header (space padded to 4 bytes) | data
//
// The header lists groups (body, magazine, action, hammer, cylinder with their pivots), surfaces and
// parts. Each part's data starts at its `offset` in the data block and holds, for N vertices and M
// indices: positions f32x3 (cm, Unreal axes, relative to the group pivot), normals i8x4, tangents i8x4
// (w is the bitangent sign), uv f32x2, colours u8x4 (R worn edge, G occlusion) and indices u32x M.
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <string_view>

namespace valoprac::vgun {
inline constexpr uint32_t Version=1;
inline constexpr size_t VertexBytes=12+4+4+8+4;

inline uint32_t u32(const uint8_t* p){return uint32_t(p[0])|uint32_t(p[1])<<8|uint32_t(p[2])<<16|uint32_t(p[3])<<24;}
inline float f32(const uint8_t* p){float v;std::memcpy(&v,p,4);return v;}
inline float snorm(uint8_t byte){const auto v=static_cast<int8_t>(byte);return std::max(-1.f,float(v)/127.f);}

struct File {std::string_view header;const uint8_t* data=nullptr;size_t size=0;const char* error=nullptr;bool ok()const{return !error;}};

/** Checks the frame of a file and returns its header and data block (the bytes must outlive the result). */
inline File open(const uint8_t* bytes,size_t size){
 File f;
 if(!bytes||size<12||std::memcmp(bytes,"VGUN",4)!=0){f.error="not a VGUN file";return f;}
 if(u32(bytes+4)!=Version){f.error="unsupported VGUN version";return f;}
 const size_t headerBytes=u32(bytes+8);
 if(headerBytes==0||headerBytes%4||headerBytes>size-12){f.error="bad VGUN header size";return f;}
 f.header=std::string_view(reinterpret_cast<const char*>(bytes+12),headerBytes);
 f.data=bytes+12+headerBytes;f.size=size-12-headerBytes;return f;
}

struct Part {size_t vertices=0,indices=0,offset=0;};
struct Arrays {const uint8_t *positions=nullptr,*normals=nullptr,*tangents=nullptr,*uvs=nullptr,*colours=nullptr,*indices=nullptr;};

/** Finds a part's arrays, after checking that they fit in the data block and every index names a vertex. */
inline bool locate(const File& f,const Part& p,Arrays& out){
 if(!f.ok()||p.vertices==0||p.indices==0||p.indices%3||p.offset%4)return false;
 if(p.vertices>f.size/VertexBytes||p.indices>f.size/4)return false;
 const size_t bytes=p.vertices*VertexBytes+p.indices*4;
 if(p.offset>f.size||bytes>f.size-p.offset)return false;
 const uint8_t* at=f.data+p.offset;
 out.positions=at;at+=p.vertices*12;out.normals=at;at+=p.vertices*4;out.tangents=at;at+=p.vertices*4;
 out.uvs=at;at+=p.vertices*8;out.colours=at;at+=p.vertices*4;out.indices=at;
 for(size_t i=0;i<p.indices;i++)if(u32(out.indices+i*4)>=p.vertices)return false;
 return true;
}
}
