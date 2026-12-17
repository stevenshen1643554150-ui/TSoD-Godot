// Coordinates are in the uncropped painting, with the origin at top left.
// Time only enters through integer harmonics of the 30-second cycle.
const common = `
uniform sampler2D painting;
uniform float cycle;
uniform vec4 crop;
varying vec2 coord;
const float tau=6.28318530718;
float t;
vec2 p;
vec3 src;
float bell(float x){return exp(-x*x);}
float spot(float x,float y,float w,float h){
  vec2 q=(p-vec2(x,y))/vec2(w,h);
  return exp(-dot(q,q));
}
float band(float x,float lo,float hi,float d){
  return smoothstep(lo-d,lo+d,x)*(1.-smoothstep(hi-d,hi+d,x));
}
float hash(vec2 q){
  vec3 r=fract(q.xyx*vec3(.1031,.103,.0973));
  r+=dot(r,r.yzx+33.33);
  return fract((r.x+r.y)*r.z);
}
float noise(vec2 q){
  vec2 a=floor(q), f=fract(q);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
             mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
}
float pattern(vec2 q){return .62*noise(q)+.26*noise(q*2.13)+.12*noise(q*5.7);}
vec2 orbit(float n){return vec2(cos(n*t),sin(n*t));}
vec3 art(vec2 q){return texture2D(painting,vec2(q.x,1.-q.y)).rgb;}
float flame(float k){return .74+.12*sin(14.*t+k)+.08*cos(33.*t+2.*k)+.06*sin(67.*t+k);}
float haze(float y,float spread,float speed){
  vec2 q=vec2(p.x*4.,(p.y-y)*12.);
  float a=pattern(q+orbit(speed)*vec2(1.9,.45));
  return bell((p.y-y+.08*(a-.5))/spread)*a;
}
// Height gradients for two crossing swells plus short capillary ripples.
vec2 swell(vec2 q){
  float a=sin(dot(q,vec2(49.,153.))-t*17.);
  float b=cos(dot(q,vec2(-88.,237.))+t*23.+a*.5);
  float d=sin(q.y*423.+q.x*63.-t*41.+b);
  return vec2(.65*a-.4*b,a+b*.56+d*.32);
}
vec3 lake(float mask, float strength, float sun, vec3 tint){
  vec2 n=swell(p);
  vec3 reflection=art(p+vec2(.0018,.0038)*strength*n*mask);
  float glint=smoothstep(1.12,1.81,n.y)*(.24+.76*noise(p*vec2(140.,330.)));
  return mix(src,reflection+tint*glint*sun,mask);
}
// Elliptical impact rings travelling through shallow water in perspective.
float drops(vec2 q,float rate){
  vec2 id=floor(q);
  float seed=hash(id);
  float age=fract(cycle*rate+seed);
  float r=length(fract(q)-.5-(vec2(seed,hash(id+7.))-.5)*.24);
  float wave=r-.33*sqrt(age);
  return sin(wave*134.)*bell(wave/.062)*(1.-age)*smoothstep(0.,.09,age);
}
`

const inkWater = `
// Distance along the fall is proportional to the square of travel time.
// Offset each filament's phase so the highlight never spans the whole lip.
float inkThreads(float strand,float travel,float speed){
  float phase=3.5*noise(vec2(strand*.68,2.));
  float a=travel-speed*t+phase;
  float b=travel*1.45-(speed+4.)*t-phase;
  return noise(vec2(strand,0.)+vec2(.17*cos(a),sin(a)))
        +noise(vec2(strand*1.7,7.)+vec2(.19*sin(b),cos(b)))-1.;
}
// Lip and foot are measured in original painting pixels, before cover cropping.
float tributary(vec2 q,vec2 lip,vec2 foot,float radius,float speed){
  float h=(q.y-lip.y)/(foot.y-lip.y);
  float fall=sqrt(max(h,0.));
  float dx=q.x-mix(lip.x,foot.x,fall);
  float mask=band(dx,-radius,radius,radius*.54)*smoothstep(0.,.11,h)*(1.-smoothstep(.72,1.,h));
  return mask*inkThreads(.66*dx+lip.y,fall*10.,speed);
}
`

const scenes = {
  'summer-beach': `
    // Map the whole sea in painting pixels. Exposed rocks stay still;
    // submerged rocks receive light but little refraction.
    vec2 q=p*vec2(1672.,941.);
    float coast=.49-.56*x+.26*max(0.,x-.40)+.009*cos(24.*x)
                -.063*(1.-smoothstep(.0,.09,x));
    // The breakers split around the foreground reef and tuck behind
    // the parasol fringe. Follow the painted lip in uncropped pixels.
    float cove=band(q.x,76.,438.,58.);
    float point=smoothstep(1040.,1145.,q.x);
    float bayLip=403.+16.*smoothstep(102.,142.,q.x)
                 -44.*smoothstep(188.,333.,q.x)-27.*smoothstep(307.,364.,q.x);
    float tipLip=180.-.162*(q.x-1060.)+2.2*sin(q.x*.072);
    coast=mix(coast,bayLip/941.,cove);
    coast=mix(coast,tipLip/941.,point);
    float d=y-coast;
    vec3 col=src;
    if(d<.106 && q.x<1250.){
      float reef=min(length((q-vec2(10.,216.))/vec2(166.,79.)),
                     length((q-vec2(18.,398.))/vec2(83.,34.)));
      reef=min(reef,length((q-vec2(36.,54.))/vec2(90.,24.)));
      reef=min(reef,length((q-vec2(179.,105.))/vec2(106.,29.)));
      reef=min(reef,length((q-vec2(166.,193.))/vec2(58.,19.)));
      reef=min(reef,length((q-vec2(314.,205.))/vec2(86.,21.)));
      float rock=length((q-vec2(23.,396.))/vec2(88.,39.));
      float clearWater=smoothstep(.90,1.27,reef)*smoothstep(.97,1.22,rock);
      // Only open water can refract. Keep the hanging tassels and rock dry.
      float fringe=min(1245.,1199.+max((71.-q.y)*.57,(q.y-71.)*.63));
      float openSea=1.-smoothstep(fringe-28.,fringe-3.,q.x);
      float shallows=max(cove,point)*openSea;
      float bend=bell((q.x-148.)/54.);
      float phase=t*5.+x*6.+.42*sin(t*2.-x*11.)+cove*(.58*bend+.24*sin(t*3.+x*33.))
                  +point*(.75+.3*sin(t*2.+x*23.));
      float shore=openSea*smoothstep(.98,1.9,reef)*band(d,-.135,.082,.022);
      vec2 n=swell(vec2(x,d)*.8);
      float tide=.5+.5*sin(phase);
      float wash=shore*(.046*tide+.008*(1.+cos(t*9.-x*12.)));
      // A low crest rolls up the beach first. A thinner film keeps
      // running after the crest collapses, then drains around the rocks.
      float run=.5+.5*sin(phase-.85);
      float rippleLip=pattern(vec2(q.x*.044,d*13.)+orbit(3.)*.84)-.5;
      float push=(.007+.031*tide+.008*rippleLip+.003*sin(phase*2.+q.x*.048));
      wash=mix(wash,shore*push,shallows);
      float edge=d-wash+.009*(pattern(vec2(84.*x,8.*d)+orbit(4.))-.5);
      float depth=1.-smoothstep(-.012,.025,edge);
      // Cross waves and shorter ripples bend around the reef shallows.
      float wake=bell((reef-1.28)/.46);
      float curl=sin(reef*11.-t*18.+x*41.)*wake;
      vec2 wave=swell(vec2(x+.28*y,y)*.54)+.58*n;
      wave+=vec2(.65*curl,curl);
      vec2 ripple=wave*vec2(.0028,.0042)*clearWater*smoothstep(-.003,.045,-edge);
      // Transport foam separately from the substrate. Fade advection out
      // well before a displaced ray can reach either rock or the fringe.
      float side=.12+shallows*(.19+.23*bend+.12*cos(phase));
      float protect=max(1.-smoothstep(174.,335.,q.x),smoothstep(985.,1170.,q.x));
      // Slide the lip along the rock's outside tangent, keeping the
      // source footprint to the right of its silhouette at every tide.
      float tangent=smoothstep(103.,150.,q.x)*(1.-smoothstep(fringe-58.,fringe-8.,q.x));
      float drift=wash*mix(1.,.62*tangent,protect)*smoothstep(1.04,1.52,reef);
      vec2 uv=p-vec2(.12*(1.-protect),1.)*drift+openSea*ripple*(1.-protect*.64);
      if(q.y>338. && q.x<215.) uv.x=max(uv.x,min(p.x,110./1672.));
      vec3 water=art(uv);
      float bubbles=noise(p*vec2(318.,235.)+orbit(5.));
      float glint=pow(max(0.,sin(74.*x+184.*y-13.*t+wave.x*2.+n.y)),10.);
      float rays=bell(3.8*(wave.x+.53*wave.y));
      float light=.068*rays+.12*glint*bubbles+.046*wave.y;
      water+=vec3(.91,1.,.82)*light*clearWater;
      float foam=bell(edge/.011)*smoothstep(.28,.78,bubbles+.11*n.x);
      if(shallows>.001 && d>-.054 && d<.103){
        // Keep sand texture registered. Only transfer the white bubbles
        // and wet-surface reflections across the moving contact line.
        float front=.008+.3*wash+run*mix(.045,.033,point)
                    +.021*rippleLip+.006*sin(phase+q.x*.064);
        float v=d-front;
        vec2 sheet=vec2(q.x-370.*front*side,q.y-941.*front);
        float cells=pattern(sheet*vec2(.092,.16)+orbit(4.)*.52);
        float fizz=noise(sheet*.39+orbit(9.)*.65);
        float rim=bell((v+.004*(fizz-.5))/.0045);
        float threads=bell((cells-.54)/.073)*smoothstep(.31,.77,fizz);
        float film=band(d,-.006,front,.006);
        // Advect only the highlights of the original foam. A sampled
        // brown stone contributes no colour even during the largest surge.
        vec3 froth=art(p-vec2(side,1.)*front+vec2(.0013,.002)*wave);
        float lace=smoothstep(.61,.85,min(froth.b,froth.g))*smoothstep(-.035,.0,v);
        float foamNet=threads*film*(.22+.27*run)+rim*(.16+.42*cells)+.61*lace;
        float crest=bell(edge/.013)*smoothstep(.36,.7,cells);
        // Attenuate the exposed substrate without sliding its grain.
        vec3 sand=src*vec3(.85,.89,.92)+vec3(.012,.024,.027);
        vec3 surface=mix(sand,water,1.-smoothstep(.0,.012,edge));
        surface=mix(surface,vec3(1.,.976,.921),min(.9,foamNet+.42*crest+.19*film*cells));
        float area=shallows*clearWater*band(d,-.034,front+.008,.015);
        col=mix(col,surface,area*smoothstep(-.008,.012,edge));
        water=mix(water,surface,area);
      }
      float damp=band(d,.004,.064,.023)*(.5+.5*sin(t*5.+x*6.-1.));
      col*=1.-.065*shore*damp;
      col=mix(col,water,openSea*depth*clearWater);
      col=mix(col,vec3(1.,.98,.93),openSea*(.32*foam*clearWater+.23*max(curl,0.)*bubbles*depth*clearWater));
    }
    float leaves=spot(.82,.81,.28,.31)+spot(.92,.12,.19,.15);
    col*=1.+.22*leaves*(pattern(p*vec2(13.,24.)+orbit(3.)*.63)-.5);
    return col;`,
  'rainy-courtyard': `
    float pool=band(y,.619,1.04,.025)*band(x,.095+.18*max(0.,y-.76),.89-.29*max(0.,y-.74),.045);
    float ring=drops(p*vec2(9.,19.),24.)+.7*drops(p*vec2(13.,28.)+.61,31.);
    vec2 flow=swell(p);
    vec3 col=art(p+pool*vec2(.001*flow.x,.003*flow.y+.009*ring));
    col+=vec3(.55,.82,.77)*pool*(.16*ring+.07*max(0.,flow.y));
    col+=vec3(1.,.55,.18)*spot(.119,.268,.044,.094)*flame(3.)*.23;
    col+=vec3(.64,.77,.71)*haze(.556,.063,2.)*.19;
    return col;`,
  pixel: `
    vec2 grid=floor(p*vec2(836.,470.))/vec2(836.,470.);
    float sea=band(y,.44,.765+.116*x,.014)*smoothstep(.12,.23,x);
    float glint=step(.73,noise(grid*vec2(47.,213.)+floor(orbit(6.)*18.)/18.));
    float track=bell((x-.73+.025*sin(4.*t+grid.y*28.))/.118);
    vec3 col=src+vec3(.48,.45,.32)*sea*glint*(.16+track*.71);
    float clouds=band(y,.01,.354,.045)*smoothstep(.69,.94,src.r);
    col*=1.+.16*clouds*(pattern(grid*6.+orbit(1.)*1.3)-.5);
    return col;`,
  valentines: `
    float harbor=band(y,.423,.744,.009)*band(x,.142,.678-.037*sin(17.*y),.014);
    vec3 col=lake(harbor,.77,.18+bell((x-.18)/.074),vec3(1.,.72,.38));
    float sunset=.53+.34*sin(t*2.)+.13*cos(t*5.);
    col+=vec3(1.,.54,.22)*spot(.179,.401,.115,.076)*sunset*.26;
    float shade=pattern(p*vec2(10.,19.)+.45*orbit(3.));
    col*=1.+(shade-.5)*smoothstep(.75,.87,y)*.3;
    return col;`,
  'winter-snow': `
    float lakeMask=band(y,.566,.733+.031*sin(x*5.),.013)*band(x,.164,.814,.05);
    vec3 col=lake(lakeMask,.46,bell((x-.204)/.078),vec3(.68,.75,.81));
    col+=vec3(.75,.88,1.)*haze(.511,.059,1.)*.22;
    float powder=haze(.901,.052,4.)*smoothstep(.53,.87,src.b);
    col=mix(col,vec3(.9,.95,1.),powder*.45);
    return col;`,
  'chinese-classical': `
    float valley=haze(.317,.131,1.)+haze(.701,.17,2.);
    vec3 col=mix(src,vec3(.997,.955,.872),valley*.52);
    // Trace the two streams separately. Their falling speed increases
    // with distance from the lip; adjacent strands have unrelated phases.
    float fall=sqrt(max(0.,y-.268));
    float path=x-.084*fall;
    float stream=band(path,.094,.112,.005)+.65*band(path,.077,.081,.003);
    float veil=stream*band(y,.302,.42,.023)*smoothstep(.59,.86,src.r);
    float threads=inkThreads(path*812.,fall*34.,9.);
    col+=vec3(.074,.084,.093)*threads*veil;
    col=mix(col,vec3(.989,.946,.854),spot(.134,.441,.047,.05)*(.21+.17*pattern(p*38.+orbit(3.))));
    if(x>.85 && y>.49 && y<.89){
      vec2 q=p*vec2(1672.,941.);
      float water;
      float mist;
      if(q.y<640.){
        water=.5*tributary(q,vec2(1534.,477.),vec2(1501.,497.),4.,6.)
             +tributary(q,vec2(1536.,510.),vec2(1516.,577.),7.,8.)
             +.78*tributary(q,vec2(1526.,516.),vec2(1500.,575.),2.6,9.)
             +.6*tributary(q,vec2(1537.,514.),vec2(1524.,565.),2.,7.);
        mist=spot(.904,.611,.019,.019);
      }else{
        water=.52*tributary(q,vec2(1524.,692.),vec2(1503.,714.),2.8,8.)
             +tributary(q,vec2(1508.,710.),vec2(1476.,793.),4.6,11.)
             +.85*tributary(q,vec2(1502.,712.),vec2(1465.,787.),2.7,10.);
        mist=spot(.879,.837,.021,.022);
      }
      col+=vec3(.092,.099,.108)*water*smoothstep(.64,.89,src.r);
      col=mix(col,vec3(.989,.946,.854),mist*(.09+.25*pattern(p*82.+orbit(4.))));
    }
    col+=vec3(.13,.041,.018)*spot(.887,.128,.081,.078)*(.5+.5*cos(t*2.));
    return col;`,
  cyberpunk: `
    // The signs and their respective puddles share the same power supply.
    float pulse=bell((cycle-.22)/.024)+bell((cycle-.72)/.016);
    float pink=.16*sin(t*4.)-pulse*(.46+.33*sin(89.*t));
    float blue=.19*sin(t*5.)+.12*cos(t*9.);
    float street=smoothstep(.55,.84,y)*band(x,.26-.75*(y-.55),.746+.78*(y-.55),.022);
    float r=drops(p*vec2(11.,23.),36.)+drops(p*vec2(8.,19.)+.45,28.);
    vec3 col=art(p+street*vec2(.001,.007)*r);
    col+=vec3(.07,.17,.22)*r*street;
    col*=1.+pink*smoothstep(.04,.44,src.r-src.g)+blue*smoothstep(.02,.37,src.b-src.r);
    col+=vec3(.91,.03,.35)*spot(.158,.214,.087,.07)*(.29+pink);
    col+=vec3(.02,.64,1.)*spot(.826,.31,.095,.082)*(.26+blue);
    col+=vec3(.13,.35,.48)*haze(.589,.057,3.)*.28;
    return col;`,
  armored: `
    float clouds=pattern(vec2(7.*x,19.*y)+orbit(1.)*vec2(1.7,.26));
    float sun=.94-.57*clouds+.08*cos(4.*t);
    vec3 col=src;
    float opening=band(x,.222,.82,.018)*band(y,.152,.56,.03);
    col+=vec3(1.,.62,.26)*opening*(.22*sun*spot(.311,.31,.21,.185)+.16*haze(.47,.055,2.));
    float floorLight=smoothstep(.556,.618,y)*spot(.29,.85,.132,.346);
    col*=1.+(sun-.62)*(floorLight+opening*.48);
    float lamps=spot(.081,.18,.029,.063)+spot(.966,.28,.028,.06);
    col+=vec3(1.,.38,.07)*lamps*(.12+.31*pow(.5+.5*cos(t*10.),6.));
    return col;`,
  'dark-magic': `
    float c=.62+.24*sin(t*3.)+.14*cos(t*7.);
    float ray=bell((x-.642+.23*y)/(.025+.12*y))*band(y,.097,.94,.062);
    float dust=pattern(vec2((x+.23*y)*42.,y*3.)+.63*orbit(2.));
    vec3 col=src+vec3(.38,.47,.94)*ray*c*(.12+.26*dust);
    col+=vec3(.34,.23,.57)*haze(.67,.084,2.)*.22;
    float fire=spot(.076,.35,.077,.139)*flame(1.)+spot(.912,.45,.074,.107)*flame(2.)
      +spot(.117,.815,.057,.168)*flame(1.)+spot(.883,.797,.055,.17)*flame(2.);
    col+=vec3(1.,.43,.107)*fire*.34;
    return col;`,
  'european-classical': `
    float sun=.75+.21*sin(2.*t)+.04*cos(5.*t);
    float rays=band(x-.38*y,-.117,.171,.112)*smoothstep(.15,.55,y);
    float tracery=pattern(vec2((x-.38*y)*41.,y*2.)+.54*orbit(2.));
    vec3 col=src*(1.+rays*(tracery*sun-.39)*.58);
    col+=vec3(.96,.67,.29)*sun*rays*(.07+.15*tracery);
    float lacquer=spot(.23,.94,.225,.063)*sun;
    col+=vec3(.15,.079,.025)*lacquer;
    return col;`,
  'modern-city': `
    float wind=sin(4.*t)+.31*cos(9.*t);
    float leaves=pattern(p*vec2(16.,33.)+vec2(.53*wind,.22*cos(t*3.)));
    float wall=band(x,.19,.88,.023)*band(y,.375,.778,.024);
    float ground=smoothstep(.76,.87,y);
    vec3 col=src*(1.+(leaves-.52)*(.43*wall+.31*ground));
    float sweep=bell((x+.17*y-.394-.17*sin(t))/.024);
    col+=vec3(1.,.78,.44)*sweep*.29*band(x,.141,.363,.01)*band(y,0.,.365,.04);
    col+=vec3(.98,.63,.36)*spot(.754,.209,.081,.093)*(.12+.1*sin(t*2.));
    return col;`,
  paper: `
    float breeze=sin(2.*t)+.36*sin(5.*t);
    float sunshade=pattern(p*vec2(4.,8.)+.22*orbit(2.));
    float line=y+.599*x+.013*breeze;
    float shadow=bell((line-.49)/.061)+bell((line-.992)/.065);
    float tip=spot(.821,.238,.137,.158);
    vec3 col=src*(1.-shadow*(.076+.067*sunshade));
    col+=vec3(.12,.106,.08)*(sunshade-.48);
    col+=vec3(.166,.151,.117)*tip*bell((x-.828+.11*cos(t*2.))/.027);
    return col;`,
  christmas: `
    float lamp=flame(1.);
    float floorLamp=spot(.265,.892,.309,.143)+spot(.119,.61,.173,.206);
    vec3 col=src*(1.+floorLamp*(lamp-.68)*.48);
    col+=vec3(1.,.48,.13)*spot(.134,.3,.117,.211)*(.1+.22*lamp);
    float garland=spot(.532,.52,.109,.213)*smoothstep(.12,.48,src.r-src.b);
    col+=vec3(1.,.63,.19)*garland*(.21+.2*cos(y*39.+t*5.));
    col+=vec3(1.,.79,.41)*spot(.53,.216,.031,.047)*(.18+.16*sin(4.*t));
    col+=vec3(.33,.56,.87)*haze(.688,.066,2.)*.13*smoothstep(.54,.78,x);
    return col;`,
  halloween: `
    float candle=spot(.124,.666,.085,.115)*flame(1.)+spot(.265,.754,.064,.091)*flame(3.);
    vec3 col=src*(1.+.41*candle*smoothstep(.08,.51,src.r-src.b));
    float vapor=haze(.246,.046,1.)*band(x,.299,.866,.089);
    col=mix(col,vec3(.54,.41,.69),vapor*.49);
    col+=vec3(.29,.231,.44)*haze(.59,.072,2.)*.29;
    col+=vec3(.97,.351,.087)*spot(.151,.84,.186,.127)*.19*flame(1.);
    return col;`
}

export function materialFor(theme) {
  return common + (theme === "chinese-classical" ? inkWater : "") + '\nvec3 illuminate(float x,float y){\n' + scenes[theme] + `
    }
    void main(){
      t=fract(cycle)*tau;
      p=(crop.xy+coord*crop.zw)/vec2(1672.,941.);
      src=art(p);
      gl_FragColor=vec4(illuminate(p.x,p.y),1.);
    }`
}
