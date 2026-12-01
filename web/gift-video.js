/* Composite decoded gift frames on the GPU at their original resolution.
   Only a tiny, bounded startup sample crosses back to the CPU. The source video
   is never displayed, so failed processing falls back to the gift's still. */
const giftVideoVertex=`
  attribute vec2 position;
  varying vec2 uv;
  void main(){
    uv=vec2(position.x*.5+.5,.5-position.y*.5);
    gl_Position=vec4(position,0.,1.);
  }`;
const giftVideoFragment=`
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  varying vec2 uv;
  uniform sampler2D frame;
  uniform vec3 green;
  uniform vec2 threshold;
  uniform vec2 texel;
  uniform float keyed;
  vec2 chroma(vec3 rgb){
    return vec2(dot(rgb,vec3(-.168736,-.331264,.5)),
                dot(rgb,vec3(.5,-.418688,-.081312)));
  }
  float screenAmount(vec3 rgb){
    vec2 color=chroma(rgb),key=chroma(green);
    // Allow modest backdrop lighting variation without treating every green
    // leaf as screen. Chroma distance keeps other hues and neutral detail intact.
    vec3 luma=vec3(.299,.587,.114);
    float shade=clamp(dot(rgb,luma)/max(dot(green,luma),.0001),.65,1.);
    float difference=distance(color,key*shade);
    float dominance=smoothstep(.02,.08,rgb.g-max(rgb.r,rgb.b));
    float likeness=dominance*(1.-smoothstep(threshold.x,threshold.y,difference));
    // Neutral glows contain a measurable screen contribution. Recover that
    // coverage too, rather than turning translucent sparkles into gray rings.
    float contribution=clamp((rgb.g-max(rgb.r,rgb.b))/max(green.g-max(green.r,green.b),.001),0.,1.);
    return keyed*max(likeness,contribution*smoothstep(0.,.1,likeness));
  }
  void main(){
    vec4 source=texture2D(frame,uv);
    vec3 rgb=source.rgb;
    float removed=screenAmount(rgb);
    float edgeSpill=0.;
    float excess=rgb.g-(rgb.r+rgb.b)*.5;
    // 4:2:0 video can spread screen green a couple of pixels into the subject.
    // Refine only green-tinted pixels adjoining the matte. Non-green foreground
    // and already-transparent background avoid the four extra texture samples.
    if(keyed>.5&&removed<.98&&excess>.005){
      vec3 a=texture2D(frame,uv+vec2(texel.x,0.)).rgb;
      vec3 b=texture2D(frame,uv-vec2(texel.x,0.)).rgb;
      vec3 c=texture2D(frame,uv+vec2(0.,texel.y)).rgb;
      vec3 d=texture2D(frame,uv-vec2(0.,texel.y)).rgb;
      float nearby=max(max(screenAmount(a),screenAmount(b)),max(screenAmount(c),screenAmount(d)));
      if(nearby>.8){
        // Compressed rims can be fully opaque. Despill them independently of
        // alpha, preserving their coverage and the color of interior details.
        edgeSpill=smoothstep(.8,1.,nearby)*smoothstep(.005,.025,excess);
        // Recover coverage from the neighboring foreground color and the key,
        // rather than eroding every green edge (which would damage green gifts).
        vec3 foreground=a-green;
        if(dot(b-green,b-green)>dot(foreground,foreground))foreground=b-green;
        if(dot(c-green,c-green)>dot(foreground,foreground))foreground=c-green;
        if(dot(d-green,d-green)>dot(foreground,foreground))foreground=d-green;
        float coverage=clamp(dot(rgb-green,foreground)/max(dot(foreground,foreground),.0001),0.,1.);
        removed=max(removed,nearby*(1.-coverage));
      }
    }
    float alpha=1.-removed;
    // Subtract the screen contribution only at keyed edges, then output
    // premultiplied alpha so compositing over light and dark UI has no halo.
    vec3 foreground=max(rgb-removed*green,0.);
    float spill=max(smoothstep(0.,.02,removed),edgeSpill);
    foreground.g=mix(foreground.g,min(foreground.g,(foreground.r+foreground.b)*.5),spill);
    gl_FragColor=vec4(min(foreground,vec3(alpha))*source.a,alpha*source.a);
  }`;

/* Reads the frame's 24 perimeter samples. `relaxed` accepts a darker or
   compressed screen that a partly covered border shows on fewer samples.
   With `report`, also returns how many opaque samples look green at all, so the
   caller can hold back a frame that would show an un-keyed screen. */
function giftScreenColor(video,sample,relaxed=false,report=false){
  const context=sample.getContext('2d',{willReadFrequently:true});
  if(!context)return null;
  context.clearRect(0,0,24,24);
  context.drawImage(video,0,0,24,24);
  const pixels=context.getImageData(0,0,24,24).data,candidates=[],tint=[0,0,0];
  let greenish=0;
  for(const position of [1,5,10,14,18,22]){
    [[position,1],[22,position],[position,22],[1,position]].forEach(([x,y],side)=>{
      const offset=(y*24+x)*4,rgb=Array.from(pixels.subarray(offset,offset+3),value=>value/255),dominance=rgb[1]-Math.max(rgb[0],rgb[2]);
      if(pixels[offset+3]>240&&dominance>=.06&&rgb[1]>=.25){greenish++;rgb.forEach((value,channel)=>{tint[channel]+=value})}
      if(pixels[offset+3]>240&&(relaxed?dominance>=.08&&rgb[1]>=.25:dominance>=.12))candidates.push({rgb,side});
    });
  }
  const result=color=>report?{color,greenish,tint:greenish?tint.map(value=>value/greenish):null}:color;
  // A broad, consistent perimeter avoids mistaking a green foreground object
  // for the backdrop, and tolerates artwork crossing one or more corners.
  const needed=relaxed?8:12;
  if(candidates.length<needed)return result(null);
  const median=[0,1,2].map(channel=>candidates.map(item=>item.rgb[channel]).sort((a,b)=>a-b)[Math.floor(candidates.length/2)]);
  const screen=candidates.filter(item=>item.rgb.reduce((sum,value,channel)=>sum+(value-median[channel])**2,0)<(relaxed?.06:.035));
  if(screen.length<needed||new Set(screen.map(item=>item.side)).size<2)return result(null);
  return result([0,1,2].map(channel=>screen.reduce((sum,item)=>sum+item.rgb[channel],0)/screen.length));
}
/* True when a WebM's alpha channel was not honored by this WebView's decoder:
   its border then arrives opaque and green instead of transparent. */
function giftAlphaIgnored(video){
  try{
    const sample=document.createElement('canvas');sample.width=sample.height=24;
    const ignored=!!giftScreenColor(video,sample,true);
    sample.width=sample.height=1;
    return ignored;
  }catch{return false}
}

function createGiftVideoRenderer(canvas,video){
  const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,depth:false,stencil:false,antialias:false,preserveDrawingBuffer:false});
  if(!gl)throw new Error('Gift video compositor is unavailable');
  let program=null,buffer=null,texture=null,sample=null,disposed=false,screen=null,samples=0,frames=0,hold=false;
  const shaders=[],initialTime=Number(video.currentTime)||0;
  const destroy=()=>{
    if(disposed)return;
    disposed=true;
    if(sample){sample.width=sample.height=1;sample=null}
    for(const shader of shaders)gl.deleteShader(shader);
    gl.deleteTexture(texture);gl.deleteBuffer(buffer);gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  try{
    if(!video.videoWidth||!video.videoHeight||Math.max(video.videoWidth,video.videoHeight)>gl.getParameter(gl.MAX_TEXTURE_SIZE))throw new Error('Gift video dimensions are unsupported');
    const compile=(type,source)=>{
      const shader=gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Gift video shader could not compile');
      return shader;
    };
    const vertex=compile(gl.VERTEX_SHADER,giftVideoVertex),fragment=compile(gl.FRAGMENT_SHADER,giftVideoFragment);
    program=gl.createProgram();
    gl.attachShader(program,vertex);
    gl.attachShader(program,fragment);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Gift video shader could not link');
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    shaders.length=0;
    gl.useProgram(program);
    buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const position=gl.getAttribLocation(program,'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const greenUniform=gl.getUniformLocation(program,'green'),thresholdUniform=gl.getUniformLocation(program,'threshold'),keyedUniform=gl.getUniformLocation(program,'keyed');
    gl.uniform1i(gl.getUniformLocation(program,'frame'),0);
    gl.uniform2f(gl.getUniformLocation(program,'texel'),2/video.videoWidth,2/video.videoHeight);
    gl.uniform3f(greenUniform,0,1,0);
    gl.uniform2f(thresholdUniform,.03,.12);
    gl.uniform1f(keyedUniform,0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    canvas.width=video.videoWidth;
    canvas.height=video.videoHeight;
    gl.viewport(0,0,canvas.width,canvas.height);
    sample=document.createElement('canvas');sample.width=sample.height=24;
    return {
      draw(){
        if(disposed||gl.isContextLost())throw new Error('Gift video compositor stopped');
        if(sample){
          // Sample every opening frame, then every eighth, until the screen is
          // found: black intros and artwork covering the border are common.
          if(samples<48||frames%8===0){
            const strict=giftScreenColor(video,sample,false,true);
            screen=strict.color||(samples>=4?giftScreenColor(video,sample,true):null);
            samples++;
            const elapsed=(Number(video.currentTime)||0)-initialTime;
            // Out of time with a green border still showing: key its average tint
            // rather than ever showing an un-keyed green screen.
            if(!screen&&strict.greenish>=4&&elapsed>=6)screen=strict.tint;
            if(screen){
              const cb=-.168736*screen[0]-.331264*screen[1]+.5*screen[2],cr=.5*screen[0]-.418688*screen[1]-.081312*screen[2],strength=Math.hypot(cb,cr);
              gl.uniform3fv(greenUniform,screen);
              gl.uniform2f(thresholdUniform,Math.max(.02,strength*.10),Math.max(.07,strength*.40));
              gl.uniform1f(keyedUniform,1);
            }
            // Until a key exists, a frame with a green border stays hidden.
            hold=!screen&&strict.greenish>=4;
            // Ordinary (non-green) video keeps the original short sampling budget.
            if(screen||!hold&&(samples>=48||elapsed>=2)){sample.width=sample.height=1;sample=null;hold=false}
          }
          frames++;
        }
        if(hold){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);return}
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      },
      destroy
    };
  }catch(error){destroy();throw error}
}
