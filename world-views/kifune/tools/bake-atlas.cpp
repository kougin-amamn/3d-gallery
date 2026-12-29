// Offline orthographic rasterizer. Per tree: 8 azimuths x 2 elevations.
// Output raw RGBA color + view-space normal/depth atlas. No GPU required.
#include <cmath>
#include <vector>
#include <fstream>
#include <algorithm>
#include <string>
#include <iostream>
struct V{float x,y,z; V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};} V operator-(V b)const{return{x-b.x,y-b.y,z-b.z};} V operator*(float s)const{return{x*s,y*s,z*s};}};
float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};} V unit(V v){return v*(1.f/std::max(1e-9f,std::sqrt(dot(v,v))));}
float sat(float x){return std::min(1.f,std::max(0.f,x));}
unsigned char pack(float x){return (unsigned char)(sat(x)*255+.5);}
float srgb(float x){return x<=.0031308f?12.92f*x:1.055f*std::pow(x,1.f/2.4f)-.055f;}
int main(int argc,char**argv){if(argc<4)return 1;std::string input=argv[1],out=argv[2];int n=std::stoi(argv[3]),W=n*11,H=n*16;
std::vector<unsigned char> color(W*H*4,0),normal(W*H*4,0);
for(int t=0;t<11;t++){std::ifstream f(input+"/"+std::to_string(t)+".bin",std::ios::binary|std::ios::ate);if(!f)return 2;auto bytes=f.tellg();f.seekg(0);std::vector<float> data((size_t)bytes/4);f.read((char*)data.data(),bytes);
for(int v=0;v<16;v++){float a=(v%8)*6.28318530718f/8,e=v<8?.08f:.85f;V d{std::sin(a)*std::cos(e),std::sin(e),std::cos(a)*std::cos(e)},right{std::cos(a),0,-std::sin(a)},up=unit(cross(d,right));std::vector<float> depth(n*n,-1e9f);
for(size_t i=0;i+11<data.size();i+=12){V p[3];float X[3],Y[3],Z[3];for(int k=0;k<3;k++){p[k]={data[i+3*k],data[i+3*k+1],data[i+3*k+2]};X[k]=(dot(p[k],right)*.48f+.5f)*n;Y[k]=(.5f-dot(p[k],up)*.48f)*n;Z[k]=dot(p[k],d);}
 float area=(X[1]-X[0])*(Y[2]-Y[0])-(Y[1]-Y[0])*(X[2]-X[0]);if(std::abs(area)<1e-6f)continue;
 int x0=std::max(0,(int)std::floor(std::min({X[0],X[1],X[2]}))),x1=std::min(n-1,(int)std::ceil(std::max({X[0],X[1],X[2]}))),y0=std::max(0,(int)std::floor(std::min({Y[0],Y[1],Y[2]}))),y1=std::min(n-1,(int)std::ceil(std::max({Y[0],Y[1],Y[2]})));
 V nn=unit(cross(p[1]-p[0],p[2]-p[0]));if(dot(nn,d)<0)nn=nn*(-1);
 // subtle baked internal occlusion based on height and radial depth, not direct illumination
 float ao=.84f+.16f*sat((p[0].y+1.f)*.5f);
 unsigned char R=pack(srgb(data[i+9]*ao)),G=pack(srgb(data[i+10]*ao)),B=pack(srgb(data[i+11]*ao));
 for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){float xx=x+.5f-X[0],yy=y+.5f-Y[0];float b=(xx*(Y[2]-Y[0])-yy*(X[2]-X[0]))/area,c=((X[1]-X[0])*yy-(Y[1]-Y[0])*xx)/area;if(b<-.002f||c<-.002f||b+c>1.002f)continue;float z=Z[0]+b*(Z[1]-Z[0])+c*(Z[2]-Z[0]);if(z<=depth[y*n+x])continue;depth[y*n+x]=z;size_t o=((v*n+y)*W+t*n+x)*4;color[o]=R;color[o+1]=G;color[o+2]=B;color[o+3]=255;normal[o]=pack(dot(nn,right)*.5f+.5f);normal[o+1]=pack(dot(nn,up)*.5f+.5f);normal[o+2]=pack(dot(nn,d)*.5f+.5f);normal[o+3]=pack(z*.5f+.5f);}
 }
}
std::cout<<"tree "<<t<<" baked\n";
}
std::ofstream c(out+"/trees-color.rgba",std::ios::binary);c.write((char*)color.data(),color.size());std::ofstream q(out+"/trees-normal.rgba",std::ios::binary);q.write((char*)normal.data(),normal.size());}
