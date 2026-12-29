// ETC1 individual-mode RGB blocks, legal subset of ETC2 RGB8. Input raw RGB
// mip levels, output 8 bytes per 4x4 block. Uses no external encoder.
#include <fstream>
#include <vector>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iostream>
const int tab[8][4]={{2,8,-2,-8},{5,17,-5,-17},{9,29,-9,-29},{13,42,-13,-42},{18,60,-18,-60},{24,80,-24,-80},{33,106,-33,-106},{47,183,-47,-183}};
struct Result{int r,g,b,t,sel[16],err;};
int clamp(int v,int a,int b){return std::min(b,std::max(a,v));}
Result sub(const int p[16][3],int flip,int group){
 int ids[8],n=0,av[3]={};for(int x=0;x<4;x++)for(int y=0;y<4;y++)if((flip?y:x)/2==group){int i=x*4+y;ids[n++]=i;for(int c=0;c<3;c++)av[c]+=p[i][c];}
 int base[3];for(int c=0;c<3;c++)base[c]=clamp((av[c]+68)/136,0,15);
 Result best{};best.err=1<<30;
 for(int shift=-1;shift<=1;shift++){int v[3];for(int c=0;c<3;c++)v[c]=clamp(base[c]+shift,0,15);
 for(int t=0;t<8;t++){Result r{};r.r=v[0];r.g=v[1];r.b=v[2];r.t=t;r.err=0;
 for(int j=0;j<8;j++){int i=ids[j],small=1<<30,bs=0;for(int k=0;k<4;k++){int e=0;for(int c=0;c<3;c++){int d=p[i][c]-clamp(v[c]*17+tab[t][k],0,255);e+=d*d;}if(e<small){small=e;bs=k;}}r.err+=small;r.sel[i]=bs;}if(r.err<best.err)best=r;
 }}
 return best;
}
int main(int argc,char**argv){if(argc<5)return 1;std::ifstream f(argv[1],std::ios::binary);std::ofstream o(argv[2],std::ios::binary);int w=std::stoi(argv[3]),h=std::stoi(argv[4]);std::vector<unsigned char> in(w*h*3);f.read((char*)in.data(),in.size());
for(int y=0;y<h;y+=4)for(int x=0;x<w;x+=4){int p[16][3];for(int i=0;i<4;i++)for(int j=0;j<4;j++)for(int c=0;c<3;c++)p[i*4+j][c]=in[(std::min(h-1,y+j)*w+std::min(w-1,x+i))*3+c];
 Result a[2][2];for(int fl=0;fl<2;fl++)for(int g=0;g<2;g++)a[fl][g]=sub(p,fl,g);
 int fl=a[0][0].err+a[0][1].err>a[1][0].err+a[1][1].err;auto r=a[fl][0],s=a[fl][1];
 uint32_t high=(uint32_t(r.r)<<28)|(uint32_t(s.r)<<24)|(uint32_t(r.g)<<20)|(uint32_t(s.g)<<16)|(uint32_t(r.b)<<12)|(uint32_t(s.b)<<8)|(r.t<<5)|(s.t<<2)|fl,low=0;
 for(int i=0;i<16;i++){int sel=((fl?i%4:i/4)<2?r:s).sel[i];low|=uint32_t(sel&1)<<i;low|=uint32_t((sel>>1)&1)<<(16+i);}
 for(int k=3;k>=0;k--)o.put((high>>(k*8))&255);for(int k=3;k>=0;k--)o.put((low>>(k*8))&255);
}}
