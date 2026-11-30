const vertex=`attribute vec2 position, source;
attribute float force;
uniform vec2 size;
varying vec2 sourcePixel;
varying float tileForce;
void main(){sourcePixel=source;tileForce=force;gl_Position=vec4(position.x/size.x*2.-1.,1.-position.y/size.y*2.,0.,1.);}`;
const fragment=`precision highp float;
varying vec2 sourcePixel;
varying float tileForce;
uniform sampler2D poster, photograph;
uniform vec2 size, pointer, photoSize;
uniform float time, energy, reduced;
uniform float rowP[6];
const float B1=.2,B2=.29067,B3=.392,B4=.632,B5=.796;
uniform vec2 tileGrid;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 imageAt(vec2 p){
  float ny=abs((p.y-size.y*.5)/(size.y*.5));
  float arc=ny*ny*(.55+.45*ny);
  float mobile=1.-smoothstep(600.,900.,size.x);
  float expansion=mix(.58,.68,smoothstep(0.,size.y,p.y))+mobile*.03;
  float curvedWidth=.59+mobile*.02+expansion*arc;
  float squeeze=mix(curvedWidth,1.,reduced);
  float x=.5+(p.x/size.x-.5)/squeeze;
  float y=p.y/size.y+time*.051;
  // Intro: each line rises into its own slot from below, staggered.
  float ty=fract(y),lo=0.,hi=B1,prog=rowP[0];
  if(ty>=B1){lo=B1;hi=B2;prog=rowP[1];}
  if(ty>=B2){lo=B2;hi=B3;prog=rowP[2];}
  if(ty>=B3){lo=B3;hi=B4;prog=rowP[3];}
  if(ty>=B4){lo=B4;hi=B5;prog=rowP[4];}
  if(ty>=B5){lo=B5;hi=1.;prog=rowP[5];}
  float ty2=ty-(1.-prog)*(hi-lo);
  // Sample with the continuous y (not fract) so mip selection doesn't jump at the loop seam.
  vec4 ink=texture2D(poster,vec2(clamp(x,0.,1.),1.-(y-ty+ty2)))*step(lo,ty2)*step(ty,.998);
  // Only the glyph mask scrolls; the photo is anchored to the viewport.
  // Plane displacement and RGB splitting still affect both layers.
  vec2 photoUV=p/size;
  float viewportAspect=size.x/size.y;
  float photoAspect=photoSize.x/photoSize.y;
  // Cover-fit, centred on the tower (x≈.62 of the photo), sky anchored at the top.
  if(viewportAspect<photoAspect){
    float span=viewportAspect/photoAspect;
    float c=clamp(.62,span*.5,1.-span*.5);
    photoUV.x=c+(photoUV.x-.5)*span;
  }else photoUV.y*=photoAspect/viewportAspect;
  vec3 photo=texture2D(photograph,vec2(photoUV.x,1.-photoUV.y)).rgb;
  photo=mix(photo,vec3(.863,.937,1.),.3);
  return photo*ink.a*step(0.,x)*step(x,1.);
}
void main(){
  vec2 plane=sourcePixel;
  float selectedForce=tileForce*(1.-reduced);
  float seed=hash(floor(sourcePixel/size*tileGrid));
  vec2 split=vec2(0.);
  vec3 rgb=vec3(imageAt(plane+split).r,imageAt(plane).g,imageAt(plane-split).b);
  gl_FragColor=vec4(rgb,1.);
}`;

async function makePoster(maxTextureSize:number){
  await document.fonts.load('100px ImpactEvent');
  const canvas=document.createElement('canvas');canvas.width=Math.min(2048,maxTextureSize);canvas.height=Math.min(4096,maxTextureSize);
  const ctx=canvas.getContext('2d')!;
  // Keep the original poster layout in logical units, rasterized at high resolution.
  ctx.scale(canvas.width/1200,canvas.height/1500);
  // Match the reference's individual glyph widths; these are drawn shapes,
  // not six strings squeezed to one common width.
  const rows=[
    {text:'FAMILY',height:300,width:1176,weights:[104,150,197,62,69,153]},
    {text:'& FRIENDS',height:136,width:1165,weights:[112,26,95,102,52,110,105,106,98]},
    {text:'EMILE SABADO 19/12',height:152,width:1176,weights:null},
    {text:'VINCENZO',height:360,width:1188,weights:[118,52,108,110,103,108,105,118]},
    {text:'ANTUAN1101',height:246,width:1170,weights:[107,107,96,104,107,107,56,56,106,56]},
    {text:'NIOZ',height:306,width:1188,weights:[222,84,232,174]},
  ];
  let y=0;
  ctx.fillStyle='#fff';ctx.font='200px ImpactEvent';ctx.textAlign='left';ctx.textBaseline='alphabetic';
  for(const [rowIndex,row] of rows.entries()){
    const gap=10;
    const weights=row.weights??[...row.text].map(char=>char===' '?12:ctx.measureText(char).width);
    const total=weights.reduce((sum,value)=>sum+value,0);
    const tracking=rowIndex===2?2:4;
    const available=row.width-tracking*(row.text.length-1);
    let x=(1200-row.width)/2;
    for(const [index,char] of [...row.text].entries()){
      const width=available*weights[index]/total;
      if(char!==' '){
        const metrics=ctx.measureText(char);
        const inkWidth=metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight;
        const inkHeight=metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent;
        ctx.save();ctx.translate(x,y);ctx.scale(width/inkWidth,(row.height-gap)/inkHeight);
        ctx.fillText(char,metrics.actualBoundingBoxLeft,metrics.actualBoundingBoxAscent);ctx.restore();
      }
      x+=width+tracking;
    }
    y+=row.height;
  }
  return canvas;
}

export async function initFriends(){
  const host=document.querySelector<HTMLElement>('.moving-poster')!;
  const canvas=host.querySelector('canvas')!;
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:true});
  if(!gl){host.classList.add('no-gl');return;}
  const maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const source=await makePoster(maxTextureSize);
  const photograph=new Image();photograph.src='/palacio-salvo-cielo.png';await photograph.decode();
  const compile=(type:number,code:string)=>{const shader=gl.createShader(type)!;gl.shaderSource(shader,code);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)||'Shader error');return shader;};
  const program=gl.createProgram()!;gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Link error');gl.useProgram(program);
  const geometry=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,geometry);
  for(const [name,count,offset] of [['position',2,0],['source',2,8],['force',1,16]] as const){
    const attribute=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(attribute);gl.vertexAttribPointer(attribute,count,gl.FLOAT,false,20,offset);
  }
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  // Mipmaps stop fine glyph edges from shimmering in the curved waist.
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
  if(anisotropy)gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.uniform1i(gl.getUniformLocation(program,'poster'),0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  let photoSource:HTMLImageElement|HTMLCanvasElement=photograph;
  if(Math.max(photograph.width,photograph.height)>maxTextureSize){
    const fitted=document.createElement('canvas'),ratio=maxTextureSize/Math.max(photograph.width,photograph.height);
    fitted.width=Math.round(photograph.width*ratio);fitted.height=Math.round(photograph.height*ratio);
    fitted.getContext('2d')!.drawImage(photograph,0,0,fitted.width,fitted.height);photoSource=fitted;
  }
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,photoSource);
  gl.uniform1i(gl.getUniformLocation(program,'photograph'),1);
  gl.uniform2f(gl.getUniformLocation(program,'photoSize'),photograph.width,photograph.height);
  const uniforms=Object.fromEntries(['size','pointer','time','energy','reduced'].map(name=>[name,gl.getUniformLocation(program,name)]));
  const field=new Float32Array(120);
  const gridLocation=gl.getUniformLocation(program,'tileGrid');
  let columns=5,rows=5,activePointer=-1;
  let pointerX=-1,pointerY=-1;
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const toggle=document.querySelector<HTMLButtonElement>('.motion-toggle')!;
  let paused=false,visible=true,frame=0,previous=0,elapsed=0,energy=0,target=0,lastTouch=0,speed=1,dragging=false;
  let introStart=performance.now();
  const rowLocation=gl.getUniformLocation(program,'rowP[0]');
  const vertices=new Float32Array(60*6*5);
  const draw=()=>{
    const width=host.clientWidth,height=host.clientHeight;
    let cursor=0;
    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
      const index=(row*columns+col)*2;
      const dx=preference.matches?0:field[index],dy=preference.matches?0:field[index+1];
      const force=Math.min(1,Math.hypot(dx,dy)*10);
      const seed=Math.sin(col*127.1+row*311.7)*43758.5453;
      const angle=(seed-Math.floor(seed)-.5)*force*.07;
      const cosine=Math.cos(angle),sine=Math.sin(angle),scale=1-force*.035;
      const tw=width/columns,th=height/rows,cx=(col+.5)*tw,cy=(row+.5)*th;
      for(const [u,v] of [[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]]){
        const x=(u-.5)*tw*scale,y=(v-.5)*th*scale;
        vertices[cursor++]=cx+x*cosine-y*sine+dx*width;
        vertices[cursor++]=cy+x*sine+y*cosine+dy*height;
        vertices[cursor++]=(col+u)*tw;vertices[cursor++]=(row+v)*th;vertices[cursor++]=force;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,geometry);gl.bufferData(gl.ARRAY_BUFFER,vertices.subarray(0,cursor),gl.DYNAMIC_DRAW);
    const since=performance.now()-introStart;gl.uniform1fv(rowLocation,[0,1,2,3,4,5].map(i=>{const t=preference.matches?1:Math.max(0,Math.min(1,(since-i*110)/850));return t===1?1:1-Math.pow(2,-10*t);}));gl.uniform1f(uniforms.time,elapsed);gl.uniform1f(uniforms.reduced,preference.matches?1:0);
    gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,columns*rows*6);
  };
  const tick=(now:number)=>{
    frame=0;if(paused||document.hidden||!visible||preference.matches){previous=0;return;}
    const actualDt=previous?(now-previous)/1000:0;
    const dt=Math.min(actualDt,.05);previous=now;if(!dragging){speed+=(1-speed)*(1-Math.exp(-.85*dt));elapsed+=speed*dt;}
    const decay=Math.exp(-3.2*actualDt);for(let i=0;i<field.length;i++){field[i]*=decay;if(Math.abs(field[i])<.00015)field[i]=0;}
    if(lastTouch&&now-lastTouch>220)target=0;
    energy+=(target-energy)*(1.-Math.exp(-dt*(target>energy?14:3.5)));
    draw();frame=requestAnimationFrame(tick);
  };
  const resume=()=>{if(!frame&&!paused&&!document.hidden&&visible&&!preference.matches)frame=requestAnimationFrame(tick);};
  new ResizeObserver(()=>{const width=host.clientWidth,height=host.clientHeight;
    const mobile=width<600;columns=mobile?6:5;rows=mobile?10:5;
    gl.uniform2f(gridLocation,columns,rows);field.fill(0);
    const dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);gl.viewport(0,0,canvas.width,canvas.height);gl.uniform2f(uniforms.size,width,height);draw();}).observe(host);
  gl.uniform2f(uniforms.pointer,-1000,-1000);
  const disturb=(event:PointerEvent)=>{
    if(paused||preference.matches)return;
    const rect=host.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
    const dx=pointerX<0?0:Math.max(-.16,Math.min(.16,x-pointerX));
    const dy=pointerY<0?0:Math.max(-.16,Math.min(.16,y-pointerY));
    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
      const distance=Math.hypot((col+.5)/columns-x,(row+.5)/rows-y);
      const t=Math.max(0,Math.min(1,distance/(columns===6?.23:.34)));
      const weight=1-t*t*(3-2*t),i=(row*columns+col)*2;
      field[i]=Math.max(-.10,Math.min(.10,field[i]+dx*weight*1.05));
      field[i+1]=Math.max(-.10,Math.min(.10,field[i+1]+dy*weight*1.05));
      if(event.type==='pointerdown')field[i+1]+=.035*weight;
    }
    pointerX=x;pointerY=y;
    gl.uniform2f(uniforms.pointer,x*rect.width,y*rect.height);target=1;lastTouch=performance.now();
  };
  // Infinite carousel: wheel / drag push the loop, then it eases back to base speed.
  let dragY=-1,dragT=0,carry=1;
  host.addEventListener('wheel',event=>{
    if(paused||preference.matches)return;event.preventDefault();
    const delta=event.deltaMode===1?event.deltaY*16:event.deltaY;
    speed=Math.max(-60,Math.min(60,speed+delta*.007));resume();
  },{passive:false});
  host.addEventListener('pointerdown',event=>{
    if(paused||preference.matches||event.pointerType==='mouse'&&event.button!==0)return;
    activePointer=event.pointerId;dragY=event.clientY;dragT=performance.now();dragging=true;carry=speed;
    host.setPointerCapture(event.pointerId);resume();
  });
  host.addEventListener('pointermove',event=>{
    if(event.pointerId!==activePointer)return;
    const now=performance.now(),dy=event.clientY-dragY,dt=Math.max(8,now-dragT)/1000;
    const step=-dy/host.clientHeight/.051;
    elapsed+=step;speed+=((step/dt)-speed)*.6;speed=Math.max(-60,Math.min(60,speed));
    dragY=event.clientY;dragT=now;draw();
  });
  const release=(event:PointerEvent)=>{
    if(event.pointerId!==activePointer)return;
    activePointer=-1;dragging=false;
    if(performance.now()-dragT>120)speed=1;else speed=Math.max(-60,Math.min(60,carry+Math.max(-10,Math.min(10,speed*.45))));
    if(host.hasPointerCapture(event.pointerId))host.releasePointerCapture(event.pointerId);
  };
  host.addEventListener('pointerup',release);
  host.addEventListener('pointercancel',release);
  toggle.addEventListener('click',()=>{paused=!paused;toggle.setAttribute('aria-pressed',String(paused));toggle.setAttribute('aria-label',paused?'Reanudar animación':'Pausar animación');if(paused){energy=target=0;field.fill(0);draw();}resume();});
  preference.addEventListener('change',()=>{energy=target=0;field.fill(0);elapsed=0;draw();resume();});
  document.addEventListener('visibilitychange',resume);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume();}).observe(host);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();host.classList.remove('is-ready');paused=true;});
  introStart=performance.now();host.classList.add('is-ready');draw();resume();
}
