const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const INSTANCE_IN = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aOut;
layout(location=3) in mat4 aM;
layout(location=7) in vec4 aCol;
layout(location=8) in vec4 aPar; // taper, pola, flash, outline
vec3 local(){ vec3 p=aPos; p.xz*=1.0+aPar.x*p.y; return p; }
vec3 dirN(vec3 n){ return normalize(aM[0].xyz*n.x/max(dot(aM[0].xyz,aM[0].xyz),1e-8)+aM[1].xyz*n.y/max(dot(aM[1].xyz,aM[1].xyz),1e-8)+aM[2].xyz*n.z/max(dot(aM[2].xyz,aM[2].xyz),1e-8)); }
`;

const FOG = `
uniform vec3 uFogCol; uniform vec4 uFog; // density, tinggi kabut, kekuatan kabut tanah, -
uniform vec3 uEye;
float fogAt(vec3 w){
  float d=length(w-uEye);
  float f=1.0-exp(-pow(d*uFog.x,1.6));
  float g=uFog.z*exp(-max(w.y,0.0)/uFog.y)*(1.0-exp(-d*0.06));
  return clamp(max(f,g),0.0,1.0);
}
`;

export const mainVS = HEAD + INSTANCE_IN + `
uniform mat4 uVP; uniform mat4 uSunVP;
out vec3 vN; out vec3 vW; out vec3 vL; out vec3 vLN; out vec4 vCol; out vec4 vPar; out vec3 vS;
void main(){
  vec3 p=local(); vec4 w=aM*vec4(p,1.0);
  vN=dirN(aNor); vW=w.xyz; vL=aPos; vLN=aNor; vCol=aCol; vPar=aPar;
  vS=(uSunVP*vec4(w.xyz+vN*0.05,1.0)).xyz*0.5+0.5;
  gl_Position=uVP*w;
}`;

export const mainFS = HEAD + FOG + `
in vec3 vN; in vec3 vW; in vec3 vL; in vec3 vLN; in vec4 vCol; in vec4 vPar; in vec3 vS;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmbSky; uniform vec3 uAmbGround; uniform vec3 uRim;
uniform vec4 uLP[10]; uniform vec3 uLC[10]; uniform int uLN;
uniform float uTime;
uniform mediump sampler2DShadow uShadow;
out vec4 o;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float line(float x,float w){ float f=abs(fract(x-0.5)-0.5); float a=fwidth(x); return 1.0-smoothstep(w,w+a*1.2,f); }
vec3 pattern(vec3 c, inout float glow){
  int id=int(vPar.y+0.5);
  if(id==0) return c;
  vec3 an=abs(vN);
  vec2 q = an.y>0.6 ? vW.xz : (an.x>an.z ? vW.zy : vW.xy);
  if(id==1){ float n=noise(q*1.3)*0.5+noise(q*9.0)*0.35; float puddle=smoothstep(0.62,0.7,noise(q*0.35)); return c*(0.72+n*0.55)*(1.0-puddle*0.35); }
  if(id==2){ float g=max(line(q.x,0.018),line(q.y,0.018)); float k=h21(floor(q+0.5)); return mix(c*(0.92+k*0.14),c*0.55,g); }
  if(id==3){ float n=noise(q*0.7)*0.6+noise(q*4.0)*0.4; return c*(0.62+n*0.75); }
  if(id==4){ vec2 b=vec2(q.x*1.6,q.y*3.6); b.x+=0.5*mod(floor(b.y+0.5),2.0); float g=max(line(b.x,0.035),line(b.y,0.06)); return mix(c*(0.85+0.3*h21(floor(b+0.5))),c*0.5,g); }
  if(id==5){ float g=line(q.y*3.0,0.04); float n=noise(vec2(q.x*2.0,floor(q.y*3.0+0.5)*7.0)); return c*(0.8+0.35*n)*(1.0-g*0.45); }
  if(id==6){ float s=step(0.5,fract((q.x+q.y)*1.4)); return mix(c,vec3(0.02,0.02,0.025),s); }
  if(id==7){ vec2 t=floor(q*0.9); return mod(t.x+t.y,2.0)<0.5?c:c*0.45; }
  if(id==8){ float s=step(0.5,fract(vL.y*3.0+0.25)); return mix(c,vec3(0.86),s); }
  if(id==9){ float g=max(line(q.x*0.5,0.012),line(q.y*0.5,0.012)); vec2 r=abs(fract(q*0.5)-0.5); float riv=smoothstep(0.045,0.03,length(r-vec2(0.44))); return c*(0.85+0.2*noise(q*3.0))*(1.0-g*0.5)+riv*0.05; }
  if(id==10){ float n=noise(q*1.6+uTime*0.5)+noise(q*3.1-uTime*0.7)*0.5; float b=smoothstep(0.95,1.05,n); glow*=0.75+n*0.5; return mix(c,c*2.0+0.15,b); }
  if(id==11){ float a=atan(vL.z,vL.x)/6.28318+0.5; bool round_=abs(vPar.x)<0.001&&abs(vLN.y)<0.9; float s=round_?fract(a*8.0):fract(vL.x*5.0); return mix(c,vec3(0.88,0.86,0.8),step(0.5,s)); }
  return c;
}
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vW);
  float glow=vCol.a;
  vec3 alb=pattern(vCol.rgb,glow);
  float sh=1.0;
  if(all(greaterThan(vS,vec3(0.002)))&&all(lessThan(vS,vec3(0.998)))){
    sh=0.0; const float e=1.0/2048.0;
    for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) sh+=texture(uShadow,vec3(vS.xy+vec2(x,y)*e*1.3,vS.z-0.0012));
    sh/=9.0;
    vec2 ed=abs(vS.xy-0.5)*2.0; sh=mix(sh,1.0,smoothstep(0.85,1.0,max(ed.x,ed.y)));
  }
  float nl=dot(N,uSunDir);
  float lit=(smoothstep(-0.08,0.3,nl)*0.65+max(nl,0.0)*0.35)*sh;
  vec3 light=mix(uAmbGround,uAmbSky,N.y*0.5+0.5)+uSunCol*lit;
  vec3 H=normalize(uSunDir+V);
  vec3 spec=uSunCol*pow(max(dot(N,H),0.0),42.0)*0.22*sh;
  for(int i=0;i<uLN;i++){
    vec3 d=uLP[i].xyz-vW; float r=length(d), R=uLP[i].w; if(r>R) continue;
    float fall=1.0-r/R; fall=fall*fall/(1.0+r*r*0.09);
    vec3 l=d/r; float k=smoothstep(-0.25,0.7,dot(N,l));
    light+=uLC[i]*fall*k;
    spec+=uLC[i]*fall*pow(max(dot(N,normalize(l+V)),0.0),36.0)*0.25;
  }
  float rim=pow(1.0-max(dot(N,V),0.0),3.2);
  vec3 c=alb*light+spec*step(0.001,vPar.w)+uRim*rim*(0.35+0.65*max(N.y,0.0))*min(vPar.w,1.0);
  c+=alb*glow;
  c=mix(c,vec3(1.6,1.5,1.25),vPar.z*0.5);
  c=mix(c,uFogCol,fogAt(vW)*(1.0-0.5*clamp(glow*0.3,0.0,1.0)));
  o=vec4(c,1.0);
}`;

export const lineVS = HEAD + INSTANCE_IN + `
uniform mat4 uVP; uniform vec3 uEye;
out vec3 vW; out vec3 vC;
void main(){
  vec4 w=aM*vec4(local(),1.0);
  float d=distance(w.xyz,uEye);
  vec3 n=normalize(normalize(aM[0].xyz)*aOut.x+normalize(aM[1].xyz)*aOut.y+normalize(aM[2].xyz)*aOut.z);
  w.xyz+=n*(0.004+0.0016*min(d,26.0))*aPar.w;
  vW=w.xyz; vC=aCol.rgb*0.07;
  gl_Position=aPar.w>0.001?uVP*w:vec4(2.0,2.0,2.0,1.0);
}`;

export const lineFS = HEAD + FOG + `
in vec3 vW; in vec3 vC; out vec4 o;
void main(){ o=vec4(mix(vC,uFogCol,fogAt(vW)),1.0); }`;

export const shadowVS = HEAD + INSTANCE_IN + `
uniform mat4 uVP; void main(){ gl_Position=uVP*aM*vec4(local(),1.0); }`;
export const shadowFS = HEAD + `void main(){}`;

export const fullVS = HEAD + `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.0-1.0,1.0,1.0); }`;

export const skyFS = HEAD + `
in vec2 vUV; out vec4 o;
uniform mat4 uCam; uniform vec2 uTan; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uFogCol; uniform vec4 uMoon; uniform vec3 uMoonCol; uniform float uStars; uniform float uTime; uniform float uCloud;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return noise(p)*0.55+noise(p*2.1)*0.28+noise(p*4.3)*0.17; }
void main(){
  vec2 n=vUV*2.0-1.0;
  vec3 d=normalize(mat3(uCam)*vec3(n*uTan,-1.0));
  float y=max(d.y,0.0);
  vec3 c=mix(uHor,uTop,pow(clamp(y*1.7,0.0,1.0),0.7));
  vec2 sp=vec2(atan(d.x,d.z)*40.0,d.y*60.0); vec2 id=floor(sp); vec2 f=fract(sp)-0.5; float r=h21(id);
  vec2 jit=(vec2(h21(id+3.1),h21(id+7.7))-0.5)*0.7;
  c+=uStars*step(0.93,r)*smoothstep(0.09,0.0,length(f-jit))*(0.6+0.4*sin(uTime*2.0+r*90.0))*smoothstep(0.02,0.25,d.y);
  float m=acos(clamp(dot(d,uMoon.xyz),-1.0,1.0))/uMoon.w;
  vec3 mc=uMoonCol*(0.82+0.18*noise(d.xy*32.0/uMoon.w*0.12+4.0));
  c+=uMoonCol*exp(-m*1.1)*0.35;
  c=mix(c,mc,smoothstep(1.03,0.97,m));
  if(d.y>0.01){ float k=fbm(d.xz/(d.y+0.18)*1.6+uTime*0.012); float cl=smoothstep(0.5,0.85,k)*uCloud*smoothstep(0.0,0.2,d.y); c=mix(c,mix(uHor*1.3,uMoonCol*0.35,0.25),cl*0.75); }
  c=mix(uFogCol,c,smoothstep(-0.02,0.16,d.y));
  o=vec4(c,1.0);
}`;

export const spriteVS = HEAD + `
layout(location=0) in vec4 aPS; layout(location=1) in vec4 aC; layout(location=2) in vec4 aX; // rot, sel, aditif, regang
uniform mat4 uVP; uniform vec3 uRight; uniform vec3 uUp;
out vec2 vUV; out vec4 vC; out float vA; out vec3 vW;
void main(){
  vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)-0.5;
  float c=cos(aX.x),s=sin(aX.x); vec2 p=vec2(q.x*aX.w,q.y); p=vec2(p.x*c-p.y*s,p.x*s+p.y*c)*aPS.w;
  vec3 w=aPS.xyz+uRight*p.x+uUp*p.y;
  float cell=aX.y; vec2 cc=vec2(mod(cell,8.0),floor(cell/8.0));
  vUV=(cc+vec2(q.x+0.5,0.5-q.y))/8.0; vC=aC; vA=aX.z; vW=w;
  gl_Position=uVP*vec4(w,1.0);
}`;
export const spriteFS = HEAD + FOG + `
in vec2 vUV; in vec4 vC; in float vA; in vec3 vW; uniform sampler2D uTex; out vec4 o;
void main(){ float t=texture(uTex,vUV).a*vC.a; if(t<0.003) discard; float f=fogAt(vW);
  vec3 c=mix(vC.rgb,uFogCol,f*(1.0-vA)); t*=1.0-f*vA*0.7; o=vec4(c*t,t*(1.0-vA)); }`;

export const quadVS = HEAD + `
uniform mat4 uVP; uniform mat4 uM; uniform vec4 uRect; out vec2 vUV; out vec3 vW;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); vUV=mix(uRect.xy,uRect.zw,vec2(q.x,1.0-q.y)); vec4 w=uM*vec4(q-0.5,0.0,1.0); vW=w.xyz; gl_Position=uVP*w; }`;
export const quadFS = HEAD + FOG + `
in vec2 vUV; in vec3 vW; uniform sampler2D uTex; uniform float uGlow; out vec4 o;
void main(){ vec4 t=texture(uTex,vUV); t.rgb=pow(t.rgb,vec3(2.2)); o=vec4(mix(t.rgb*uGlow,uFogCol*t.a,fogAt(vW)),t.a); }`;

export const downFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst; out vec4 o;
vec3 s(vec2 d){ return min(texture(uTex,vUV+d*uPx).rgb,vec3(12.0)); }
void main(){ vec3 c=s(vec2(0))*0.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*0.1875;
  if(uFirst>0.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(0.75,1.7,l); }
  o=vec4(c,1.0); }`;
export const upFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform vec2 uPx; out vec4 o;
void main(){ vec3 c=texture(uTex,vUV).rgb*4.0; for(int i=0;i<4;i++){ vec2 a=vec2(i==0?-1:i==1?1:0,i==2?-1:i==3?1:0); c+=texture(uTex,vUV+a*uPx).rgb*2.0; vec2 b=vec2((i&1)*2-1,(i>>1)*2-1); c+=texture(uTex,vUV+b*uPx).rgb; } o=vec4(c/16.0,1.0); }`;

export const postFS = HEAD + `
in vec2 vUV; uniform sampler2D uTex; uniform sampler2D uBloom; uniform float uHurt; uniform float uWhite; uniform float uFade; uniform float uExp; uniform float uTime; uniform float uSat; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
void main(){
  vec2 d=vUV-0.5; float r=dot(d,d); float ca=(0.0012+uHurt*0.012)*r*4.0;
  vec3 c=vec3(texture(uTex,vUV+d*ca).r,texture(uTex,vUV).g,texture(uTex,vUV-d*ca).b);
  c+=texture(uBloom,vUV).rgb*0.55;
  c=aces(c*uExp);
  c=pow(c,vec3(1.0/2.2));
  float l=dot(c,vec3(0.3,0.59,0.11)); c=mix(vec3(l),c,uSat);
  c*=1.0-smoothstep(0.16,0.75,r)*0.6;
  c=mix(c,vec3(0.75,0.05,0.06),uHurt*smoothstep(0.02,0.42,r)*0.85);
  c=mix(c,vec3(1.0),uWhite);
  c*=1.0-uFade;
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uTime)*43758.5)-0.5)*0.014;
  o=vec4(c,1.0);
}`;
