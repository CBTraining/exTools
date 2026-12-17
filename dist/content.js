"use strict";(()=>{var Ue="extools-drop-video";function ze(t,e,n){return t.id!==e||t.tab!==void 0?!1:t.url===void 0||t.url.startsWith(n)}function $e(t,e){if(!t||!e)return!1;try{let n=new URL(t),o=new URL(e);return n.origin!=="null"&&n.origin===o.origin}catch{return!1}}function We(t){if(!t)return!0;let e=t.split(";")[0].trim().toLowerCase();return!!(!e||e.startsWith("video/")||e==="application/octet-stream"||e==="binary/octet-stream"||e==="application/mp4"||e==="application/ogg")}var St=/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;function ce(t){if(!Number.isFinite(t)||t<0)return"0 b";if(t<1024)return`${Math.round(t)} b`;let e=t/1024;return e<1024?`${e.toFixed(1)} kb`:`${(e/1024).toFixed(2)} mb`}function je(t,e="file"){let n=String(t||"").replace(/[<>:"/\\|?*\u0000-\u001F\u007F]/g,"_").replace(/\.\.+/g,"_").replace(/\s+/g,"_").replace(/_+/g,"_").replace(/^[_.-]+|[_.-]+$/g,"").slice(0,80);return(!n||St.test(n))&&(n=e),n}function Ye(t,e,n="clip"){let o=[t,e].filter(Boolean);for(let r of o)try{let a=new URL(r);if(a.protocol==="blob:"||a.protocol==="data:")continue;let c=a.pathname.split("/").filter(Boolean),s=c[c.length-1];if(s){let i=decodeURIComponent(s).replace(/\.[a-z0-9]{1,6}$/i,""),u=je(i,"");if(u&&u.length>=2&&!/^(index|watch|embed|video|media|image|img)$/i.test(u))return u}let l=a.hostname.replace(/^www\./,"").split(".")[0];if(l)return`${je(l,n)}_${Date.now().toString(36)}`}catch{}return`${n}_${Date.now().toString(36)}`}function Ie(t,e){return`${Ye(t,e,"clip")}.gif`}function de(t,e){return`${Ye(t,e,"image")}.png`}var H='system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';var Ke="extools-eyedropper-host";function Tt(){let t=window.EyeDropper;return typeof t=="function"?t:null}function kt(t){let e=t.replace(/^#/,"");if(!/^[0-9a-f]{6}$/i.test(e))return"";let n=parseInt(e.slice(0,2),16),o=parseInt(e.slice(2,4),16),r=parseInt(e.slice(4,6),16);return`rgb(${n}, ${o}, ${r})`}var Mt=`
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    font-family: ${H};
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .pill {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px 9px 14px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 999px;
    color: #ffffff;
    animation: cc-pick-in 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes cc-pick-in {
    from { opacity: 0; transform: translateY(-8px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .pick-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    border: none;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    color: #080a0c;
    font-size: 12px;
    font-weight: 650;
    padding: 5px 12px;
    border-radius: 999px;
    cursor: pointer;
    transition: filter 0.14s ease, transform 0.1s ease;
  }

  .pick-btn:hover {
    filter: brightness(1.06);
  }

  .pick-btn:active {
    transform: scale(0.97);
  }

  .hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.85);
    white-space: nowrap;
  }

  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.72);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
  }
`,ve=class{constructor(e,n){this.onPicked=e;this.onError=n}host=null;onKeyBound=null;async start(){this.closePrompt();let e=Tt();if(!e){this.onError("Color picker is not supported in this browser.");return}try{let o=await new e().open();this.handleResult(o.sRGBHex)}catch(n){if((n instanceof DOMException?n.name:"")==="AbortError")return;this.showGesturePill(e)}}handleResult(e){let n=e.trim().toLowerCase(),o=kt(n);this.onPicked(n,o)}showGesturePill(e){this.closePrompt();let n=document.createElement("div");n.id=Ke;let o=n.attachShadow({mode:"closed"}),r=document.createElement("style");r.textContent=Mt,o.appendChild(r);let a=document.createElement("div");a.className="pill";let c=document.createElement("span");c.className="hint",c.textContent="Ready to sample a color";let s=document.createElement("button");s.type="button",s.className="pick-btn",s.textContent="Open eyedropper",s.addEventListener("click",()=>{this.closePrompt(),new e().open().then(u=>this.handleResult(u.sRGBHex)).catch(u=>{u instanceof DOMException&&u.name==="AbortError"||this.onError("Could not open eyedropper on this page.")})});let l=document.createElement("button");l.type="button",l.className="close-btn",l.textContent="\xD7",l.title="Cancel",l.addEventListener("click",()=>this.closePrompt()),a.appendChild(c),a.appendChild(s),a.appendChild(l),o.appendChild(a),(document.documentElement||document.body).appendChild(n),this.host=n,this.onKeyBound=i=>{i.key==="Escape"&&this.closePrompt()},window.addEventListener("keydown",this.onKeyBound,!0)}closePrompt(){this.onKeyBound&&(window.removeEventListener("keydown",this.onKeyBound,!0),this.onKeyBound=null),this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(Ke);e&&e.remove()}};function Je(t,e=1,n="normal"){let o=Math.max(.1,t),r=Math.max(.25,Math.min(4,Number.isFinite(e)?e:1)),a=Math.max(.1,o/r);return n==="boomerang"?a*2:a}function _t(t){return t<=32?.2:t<=64?.28:t<=128?.36:.45}function qe(t,e,n,o,r){let a=Math.max(1,Math.round(Math.max(.1,n)*o));return Math.round(t*e*a*_t(r))}function Xe(t){let e=Math.round(t);return e%2===0?e:Math.max(2,e-1)}function Ze(t,e,n){let o=Math.max(2,t),a=Math.max(2,e)/o,c=Math.max(96,Math.min(o,n)),s=Xe(c),l=Math.max(54,Xe(s*a));return{width:s,height:l}}var Qe="extools-custom-modal-host",At=`
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: ${H};
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.58);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    animation: cc-fade-in 0.16s ease-out;
  }

  @keyframes cc-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .modal {
    width: 100%;
    max-width: 448px;
    max-height: 92vh;
    overflow-y: auto;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 18px;
    padding: 18px 20px 20px;
    animation: cc-modal-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .modal::-webkit-scrollbar {
    width: 6px;
  }

  .modal::-webkit-scrollbar-track {
    background: transparent;
    margin: 8px 0;
  }

  .modal::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.18);
    border-radius: 999px;
  }

  .modal::-webkit-scrollbar-thumb:hover {
    background: rgba(45, 212, 191, 0.55);
  }

  @keyframes cc-modal-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }

  .title-group {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .logo-badge {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(163, 230, 53, 0.3);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .logo-badge svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 650;
    letter-spacing: -0.015em;
    color: #ffffff;
  }

  .subtitle {
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.58);
    margin-top: 1px;
  }

  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.72);
    font-size: 16px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(163, 230, 53, 0.45);
    color: #ffffff;
  }

  .preview-card {
    display: flex;
    gap: 12px;
    align-items: center;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 11px;
    padding: 9px 10px;
    margin-bottom: 14px;
  }

  .thumb {
    width: 84px;
    height: 50px;
    border-radius: 7px;
    object-fit: cover;
    background: rgba(255, 255, 255, 0.05);
    flex-shrink: 0;
  }

  .thumb-placeholder {
    width: 84px;
    height: 50px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11.5px;
    font-weight: 550;
    flex-shrink: 0;
  }

  .meta-info {
    flex: 1;
    min-width: 0;
  }

  .meta-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 5px;
  }

  .pill {
    font-size: 11px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(45, 212, 191, 0.1);
    border: 1px solid rgba(45, 212, 191, 0.25);
    color: #2dd4bf;
  }

  .section {
    margin-bottom: 13px;
  }

  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }

  label {
    font-size: 12px;
    font-weight: 550;
    color: rgba(255, 255, 255, 0.85);
  }

  .hint {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.56);
  }

  .trim-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .input-box {
    width: 100%;
    background: rgba(0, 0, 0, 0.55);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 8px;
    padding: 7px 10px;
    color: #ffffff;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    outline: none;
    transition: border-color 0.15s ease;
  }

  .input-box:focus {
    border-color: #2dd4bf;
  }

  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.82);
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: border-color 0.14s ease, background 0.14s ease, color 0.14s ease, transform 0.1s ease;
  }

  .chip:hover {
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.28);
    color: #ffffff;
  }

  .chip:active {
    transform: scale(0.97);
  }

  .chip.active {
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    border-color: transparent;
    color: #080a0c;
    font-weight: 650;
  }

  .toggle-label {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.8);
  }

  .toggle-label input[type="checkbox"] {
    appearance: none;
    -webkit-appearance: none;
    width: 28px;
    height: 16px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.18);
    position: relative;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.18s ease, border-color 0.18s ease;
  }

  .toggle-label input[type="checkbox"]::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #ffffff;
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), background 0.18s ease;
  }

  .toggle-label input[type="checkbox"]:checked {
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    border-color: transparent;
  }

  .toggle-label input[type="checkbox"]:checked::after {
    transform: translateX(12px);
    background: #080a0c;
  }

  .estimate-bar {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    padding: 9px 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 14px 0 15px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .estimate-value {
    font-weight: 650;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .estimate-value.capped {
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 50%, #a855f7 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .footer {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
  }

  .btn-secondary {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.88);
    padding: 8px 14px;
    border-radius: 9px;
    font-size: 12.5px;
    font-weight: 550;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
  }

  .btn-secondary:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.28);
  }

  .btn-secondary:active {
    transform: scale(0.97);
  }

  .btn-primary {
    border: none;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    color: #080a0c;
    padding: 8px 16px;
    border-radius: 9px;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    transition: filter 0.15s ease, transform 0.1s ease;
  }

  .btn-primary:hover {
    filter: brightness(1.06);
  }

  .btn-primary:active {
    transform: scale(0.97);
  }

  .quick-link {
    background: none;
    border: none;
    font-size: 11.5px;
    font-weight: 550;
    cursor: pointer;
    padding: 0;
    color: #2dd4bf;
  }

  .quick-link:hover {
    text-decoration: underline;
  }

  .custom-mb-wrap {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`,oe="http://www.w3.org/2000/svg";function Dt(){let t=document.createElementNS(oe,"svg");t.setAttribute("viewBox","0 0 20 20"),t.setAttribute("fill","none");let e=document.createElementNS(oe,"defs"),n=document.createElementNS(oe,"linearGradient");n.setAttribute("id","cc-modal-grad"),n.setAttribute("x1","0%"),n.setAttribute("y1","0%"),n.setAttribute("x2","100%"),n.setAttribute("y2","100%");let o=document.createElementNS(oe,"stop");o.setAttribute("offset","0%"),o.setAttribute("stop-color","#a3e635");let r=document.createElementNS(oe,"stop");r.setAttribute("offset","100%"),r.setAttribute("stop-color","#2dd4bf"),n.appendChild(o),n.appendChild(r),e.appendChild(n),t.appendChild(e);let a=document.createElementNS(oe,"path");return a.setAttribute("d","M6.5 4.8L15.2 10L6.5 15.2V4.8Z"),a.setAttribute("fill","url(#cc-modal-grad)"),t.appendChild(a),t}var ye=class{host=null;onKeyDownBound=null;open(e,n,o){this.close();let r=document.createElement("div");r.id=Qe;let a=r.attachShadow({mode:"closed"}),c=document.createElement("style");c.textContent=At,a.appendChild(c);let s=e.duration>0?e.duration:15,l=n.gifDefaults.maxDurationSec>0?Math.min(s,n.gifDefaults.maxDurationSec):s,i={startSec:0,endSec:Number(l.toFixed(1)),speed:1,playbackMode:"normal",fps:n.gifDefaults.fps,maxWidth:n.gifDefaults.maxWidth,maxColors:n.gifDefaults.maxColors,dither:n.gifDefaults.dither,sizeCapMode:"50",customMb:n.gifDefaults.sizeCapMb||50,filename:e.suggestedFilename||"clip.gif"},u=document.createElement("div");u.className="backdrop",u.addEventListener("click",m=>{m.target===u&&this.close()});let g=document.createElement("div");g.className="modal",g.setAttribute("role","dialog"),g.setAttribute("aria-label","Save as gif (custom)");let p=document.createElement("div");p.className="top-bar";let f=document.createElement("div");f.className="title-group";let b=document.createElement("div");b.className="logo-badge",b.appendChild(Dt());let T=document.createElement("div"),x=document.createElement("h2");x.textContent="Save as gif (custom)";let d=document.createElement("div");d.className="subtitle",d.textContent="Trim, adjust speed or loop mode, and set a file-size cap",T.appendChild(x),T.appendChild(d),f.appendChild(b),f.appendChild(T),p.appendChild(f);let C=document.createElement("button");C.type="button",C.className="close-btn",C.textContent="\xD7",C.addEventListener("click",()=>this.close()),p.appendChild(C),g.appendChild(p);let y=document.createElement("div");if(y.className="preview-card",e.previewDataUrl){let m=document.createElement("img");m.className="thumb",m.src=e.previewDataUrl,m.alt="Video preview",y.appendChild(m)}else{let m=document.createElement("div");m.className="thumb-placeholder",m.textContent="video",y.appendChild(m)}let w=document.createElement("div");w.className="meta-info";let v=document.createElement("div");v.style.fontSize="12.5px",v.style.fontWeight="550",v.style.whiteSpace="nowrap",v.style.overflow="hidden",v.style.textOverflow="ellipsis",v.textContent=e.suggestedFilename,w.appendChild(v);let A=document.createElement("div");A.className="meta-pills";let D=document.createElement("span");D.className="pill",D.textContent=`${e.width}\xD7${e.height}`,A.appendChild(D);let O=document.createElement("span");if(O.className="pill",O.textContent=e.duration>0?`${e.duration.toFixed(1)}s`:"Live stream",A.appendChild(O),e.isBlob){let m=document.createElement("span");m.className="pill",m.textContent="Stream capture",A.appendChild(m)}w.appendChild(A),y.appendChild(w),g.appendChild(y);let F=document.createElement("div");F.className="estimate-bar";let B=document.createElement("span");B.style.color="rgba(255, 255, 255, 0.62)";let N=document.createElement("span");N.className="estimate-value",F.appendChild(B),F.appendChild(N);let k=()=>{if(i.sizeCapMode==="none")return;let m=i.sizeCapMode==="custom"?Math.max(.5,i.customMb):Number(i.sizeCapMode);return Math.round(m*1024*1024)},S=()=>{let m=Math.max(.1,i.endSec-i.startSec),be=Je(m,i.speed,i.playbackMode),De=i.maxWidth>0?i.maxWidth:Math.min(e.width,1280),ne=Ze(e.width,e.height,De),W=qe(ne.width,ne.height,be,i.fps,i.maxColors),K=k(),xe=i.playbackMode!=="normal"?` \xB7 ${i.playbackMode}`:"",le=i.speed!==1?` \xB7 ${i.speed}\xD7`:"";B.textContent=`${be.toFixed(1)}s \xB7 ${ne.width}\xD7${ne.height} \xB7 ${i.fps} fps${le}${xe}`,K&&W>K?(N.className="estimate-value capped",N.textContent=`Auto-fit < ${ce(K)}`):(N.className="estimate-value",N.textContent=`~${ce(W)}`)},_=document.createElement("div");_.className="section";let z=document.createElement("div");z.className="section-head";let h=document.createElement("label");h.textContent="Trim range (seconds)",z.appendChild(h);let E=document.createElement("div");if(E.style.display="flex",E.style.gap="10px",e.currentTime>.2){let m=document.createElement("button");m.type="button",m.className="quick-link",m.textContent=`Start @ ${e.currentTime.toFixed(1)}s`,m.addEventListener("click",()=>{i.startSec=Number(e.currentTime.toFixed(1)),i.endSec<=i.startSec+.5&&(i.endSec=Number(Math.min(s,i.startSec+10).toFixed(1))),I.value=String(i.startSec),L.value=String(i.endSec),S()}),E.appendChild(m)}let M=document.createElement("button");M.type="button",M.className="quick-link",M.textContent="Full video",M.addEventListener("click",()=>{i.startSec=0,i.endSec=Number(s.toFixed(1)),I.value="0",L.value=String(i.endSec),S()}),E.appendChild(M),z.appendChild(E),_.appendChild(z);let G=document.createElement("div");G.className="trim-grid";let I=document.createElement("input");I.type="number",I.className="input-box",I.min="0",I.max=String(Math.max(.1,s-.1)),I.step="0.1",I.value=String(i.startSec),I.placeholder="Start (s)",I.addEventListener("input",()=>{i.startSec=Math.max(0,Number(I.value)||0),S()});let L=document.createElement("input");L.type="number",L.className="input-box",L.min="0.2",L.max=String(Math.max(1,s)),L.step="0.1",L.value=String(i.endSec),L.placeholder="End (s)",L.addEventListener("input",()=>{i.endSec=Math.max(i.startSec+.2,Number(L.value)||s),S()}),G.appendChild(I),G.appendChild(L),_.appendChild(G),g.appendChild(_);function Z(m,be,De,ne){let W=document.createElement("div");W.className="section";let K=document.createElement("div");K.className="section-head";let xe=document.createElement("label");xe.textContent=m,K.appendChild(xe),W.appendChild(K);let le=document.createElement("div");le.className="chip-row";let He=[];for(let Ne of be){let X=document.createElement("button");X.type="button",X.className=`chip ${Ne.value===De?"active":""}`,X.textContent=Ne.label,X.addEventListener("click",()=>{for(let Ct of He)Ct.classList.remove("active");X.classList.add("active"),ne(Ne.value),S()}),He.push(X),le.appendChild(X)}return W.appendChild(le),g.appendChild(W),W}Z("Speed",[{label:"0.5\xD7",value:.5},{label:"1\xD7",value:1},{label:"1.5\xD7",value:1.5},{label:"2\xD7",value:2}],i.speed,m=>{i.speed=m}),Z("Playback",[{label:"Normal",value:"normal"},{label:"Reverse",value:"reverse"},{label:"Boomerang",value:"boomerang"}],i.playbackMode,m=>{i.playbackMode=m}),Z("Frame rate",[8,10,12,15,20,24].map(m=>({label:`${m} fps`,value:m})),i.fps,m=>{i.fps=m}),Z("Max width",[{label:"Original",value:0},{label:"720px",value:720},{label:"640px",value:640},{label:"480px",value:480},{label:"360px",value:360}],i.maxWidth,m=>{i.maxWidth=m});let wt=Z("Color palette",[{label:"High (256)",value:256},{label:"Balanced (128)",value:128},{label:"Compact (64)",value:64}],i.maxColors,m=>{i.maxColors=m}),Me=document.createElement("div");Me.style.marginTop="8px";let fe=document.createElement("label");fe.className="toggle-label";let ae=document.createElement("input");ae.type="checkbox",ae.checked=i.dither,ae.addEventListener("change",()=>{i.dither=ae.checked}),fe.appendChild(ae),fe.appendChild(document.createTextNode("Ordered dithering (smoother gradients)")),Me.appendChild(fe),wt.appendChild(Me);let Q=document.createElement("div");Q.className="custom-mb-wrap",Q.style.display="none";let V=document.createElement("input");V.type="number",V.className="input-box",V.min="0.5",V.max="500",V.step="0.5",V.value=String(i.customMb),V.style.width="110px",V.addEventListener("input",()=>{i.customMb=Math.max(.5,Number(V.value)||50),S()});let _e=document.createElement("span");_e.className="hint",_e.textContent="mb maximum file size",Q.appendChild(V),Q.appendChild(_e),Z("File size limit",[{label:"No limit",value:"none"},{label:"< 8 mb",value:"8"},{label:"< 10 mb",value:"10"},{label:"< 25 mb",value:"25"},{label:"< 50 mb",value:"50"},{label:"Custom",value:"custom"}],i.sizeCapMode,m=>{i.sizeCapMode=m,Q.style.display=m==="custom"?"flex":"none"}).appendChild(Q);let ge=document.createElement("div");ge.className="section";let Ae=document.createElement("div");Ae.className="section-head";let Ve=document.createElement("label");Ve.textContent="Output filename",Ae.appendChild(Ve),ge.appendChild(Ae);let ee=document.createElement("input");ee.type="text",ee.className="input-box",ee.value=i.filename,ee.addEventListener("input",()=>{i.filename=ee.value.trim()||"clip.gif"}),ge.appendChild(ee),g.appendChild(ge),g.appendChild(F),S();let he=document.createElement("div");he.className="footer";let se=document.createElement("button");se.type="button",se.className="btn-secondary",se.textContent="Cancel",se.addEventListener("click",()=>this.close());let te=document.createElement("button");te.type="button",te.className="btn-primary",te.textContent="Convert & save gif",te.addEventListener("click",()=>{let m={fps:i.fps,maxWidth:i.maxWidth,maxColors:i.maxColors,dither:i.dither,startTimeSec:Math.max(0,i.startSec),endTimeSec:Math.max(i.startSec+.2,i.endSec),speed:i.speed,playbackMode:i.playbackMode,maxBytes:k(),filename:i.filename.endsWith(".gif")?i.filename:`${i.filename}.gif`};this.close(),o(m)}),he.appendChild(se),he.appendChild(te),g.appendChild(he),u.appendChild(g),a.appendChild(u),(document.documentElement||document.body).appendChild(r),this.host=r,te.focus(),this.onKeyDownBound=m=>{m.key==="Escape"&&this.close()},window.addEventListener("keydown",this.onKeyDownBound,!0)}close(){this.onKeyDownBound&&(window.removeEventListener("keydown",this.onKeyDownBound,!0),this.onKeyDownBound=null),this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(Qe);e&&e.remove()}};var Le="extools-image-dock-host",Nt=`
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 2147483647;
    font-family: ${H};
    -webkit-font-smoothing: antialiased;
    pointer-events: none;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .card {
    pointer-events: auto;
    width: 236px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 15px;
    overflow: hidden;
    touch-action: none;
    animation: cc-dock-in 0.24s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease;
  }

  .card:hover {
    border-color: rgba(163, 230, 53, 0.38);
  }

  .card.swiping {
    transition: border-color 0.18s ease;
    cursor: grabbing;
    user-select: none;
  }

  .card.dragging {
    border-color: rgba(45, 212, 191, 0.72);
    transform: scale(0.97);
    opacity: 0.78;
  }

  .card.closing {
    opacity: 0;
    transform: translateX(36px) scale(0.97);
    pointer-events: none;
  }

  .card.closing-up {
    opacity: 0;
    transform: translateY(-44px) scale(0.96);
    pointer-events: none;
  }

  @keyframes cc-dock-in {
    from {
      opacity: 0;
      transform: translateY(-10px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px 6px;
    gap: 6px;
    cursor: grab;
    user-select: none;
  }

  .top-row:active {
    cursor: grabbing;
  }

  .title-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .title-wrap svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    display: block;
  }

  .title-text {
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #ffffff;
    white-space: nowrap;
  }

  .count-pill {
    font-size: 10px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(45, 212, 191, 0.12);
    border: 1px solid rgba(45, 212, 191, 0.28);
    color: #2dd4bf;
  }

  .top-actions {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .clear-btn {
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.68);
    font-size: 10.5px;
    font-weight: 500;
    padding: 2px 7px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
  }

  .clear-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(255, 255, 255, 0.25);
    color: #ffffff;
  }

  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.72);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(163, 230, 53, 0.4);
    color: #ffffff;
  }

  .thumb-stage {
    position: relative;
    margin: 0 10px;
    height: 124px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.09);
    background-color: rgba(255, 255, 255, 0.03);
    background-image:
      linear-gradient(45deg, rgba(255, 255, 255, 0.04) 25%, transparent 25%),
      linear-gradient(-45deg, rgba(255, 255, 255, 0.04) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, rgba(255, 255, 255, 0.04) 75%),
      linear-gradient(-45deg, transparent 75%, rgba(255, 255, 255, 0.04) 75%);
    background-size: 14px 14px;
    background-position: 0 0, 0 7px, 7px -7px, -7px 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: grab;
  }

  .thumb-stage:active {
    cursor: grabbing;
  }

  .thumb-img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    user-select: none;
    -webkit-user-drag: element;
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .thumb-stage:hover .thumb-img {
    transform: scale(1.03);
  }

  .drag-hint {
    position: absolute;
    bottom: 6px;
    left: 50%;
    transform: translateX(-50%);
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-size: 10.5px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.9);
    pointer-events: none;
    white-space: nowrap;
    transition: opacity 0.16s ease;
  }

  .card.dragging .drag-hint {
    opacity: 0;
  }

  .meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px 8px;
    gap: 8px;
    cursor: grab;
    user-select: none;
  }

  .meta-text {
    min-width: 0;
    flex: 1;
  }

  .file-name {
    font-size: 11.5px;
    font-weight: 550;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .file-stats {
    font-size: 10.5px;
    color: rgba(255, 255, 255, 0.58);
    font-variant-numeric: tabular-nums;
    margin-top: 1px;
  }

  .btn-group {
    display: flex;
    gap: 5px;
    flex-shrink: 0;
  }

  .mini-btn {
    border: 1px solid rgba(255, 255, 255, 0.13);
    background: rgba(255, 255, 255, 0.05);
    color: #ffffff;
    font-size: 11px;
    font-weight: 500;
    padding: 4px 8px;
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
  }

  .mini-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(45, 212, 191, 0.5);
  }

  .mini-btn:active {
    transform: scale(0.95);
  }

  .stack-strip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px 9px;
  }

  .stack-item {
    position: relative;
    width: 38px;
    height: 32px;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    overflow: hidden;
    padding: 0;
    cursor: pointer;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: border-color 0.14s ease, transform 0.12s ease;
  }

  .stack-item:hover {
    border-color: rgba(255, 255, 255, 0.32);
    transform: translateY(-1px);
  }

  .stack-item.active {
    border-color: #2dd4bf;
  }

  .stack-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    user-select: none;
    -webkit-user-drag: element;
  }

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    .card,
    .thumb-img {
      animation: none !important;
      transition: none !important;
    }
  }
`,j="http://www.w3.org/2000/svg";function It(){let t=document.createElementNS(j,"svg");t.setAttribute("viewBox","0 0 20 20"),t.setAttribute("fill","none");let e=document.createElementNS(j,"defs"),n=document.createElementNS(j,"linearGradient");n.setAttribute("id","cc-dock-grad"),n.setAttribute("x1","0%"),n.setAttribute("y1","0%"),n.setAttribute("x2","100%"),n.setAttribute("y2","100%");let o=document.createElementNS(j,"stop");o.setAttribute("offset","0%"),o.setAttribute("stop-color","#a3e635");let r=document.createElementNS(j,"stop");r.setAttribute("offset","100%"),r.setAttribute("stop-color","#2dd4bf"),n.appendChild(o),n.appendChild(r),e.appendChild(n),t.appendChild(e);let a=document.createElementNS(j,"rect");a.setAttribute("x","2.5"),a.setAttribute("y","3.5"),a.setAttribute("width","15"),a.setAttribute("height","13"),a.setAttribute("rx","2.5"),a.setAttribute("stroke","url(#cc-dock-grad)"),a.setAttribute("stroke-width","1.7"),t.appendChild(a);let c=document.createElementNS(j,"circle");c.setAttribute("cx","7"),c.setAttribute("cy","7.8"),c.setAttribute("r","1.3"),c.setAttribute("fill","url(#cc-dock-grad)"),t.appendChild(c);let s=document.createElementNS(j,"path");return s.setAttribute("d","M4.5 14L8.2 10.4L10.8 12.8L13.2 10.6L16 14"),s.setAttribute("stroke","url(#cc-dock-grad)"),s.setAttribute("stroke-width","1.6"),s.setAttribute("stroke-linecap","round"),s.setAttribute("stroke-linejoin","round"),t.appendChild(s),t}function et(t){let e=atob(t),n=new Uint8Array(e.length);for(let o=0;o<e.length;o++)n[o]=e.charCodeAt(o);return new Blob([n],{type:"image/png"})}var Ee=class{constructor(e,n,o,r){this.onDownloadPng=e;this.onDismissShelf=n;this.onSelectItem=o;this.onClearAll=r;this.onPageHideBound=()=>this.cleanupLocalDom()}host=null;cardEl=null;blobUrls=[];currentSignature=null;activeShelfToken=null;itemCount=0;dismissing=!1;wheelResetTimer=null;closeTimer=null;onPageHideBound;dispose(){this.cleanupLocalDom()}show(e,n){let o=e.items??[];if(o.length===0){this.cleanupLocalDom();return}let r=o.find(h=>h.shelfToken===e.activeToken)??o[0],a=`${r.shelfToken}|${o.map(h=>h.shelfToken).join(",")}`;if(this.currentSignature===a&&this.host&&document.getElementById(Le)&&!this.dismissing){n&&this.tryCopyBlobToClipboard(et(r.pngBase64));return}this.cleanupLocalDom();let c=o.map(h=>{let E=et(h.pngBase64),M=new File([E],h.filename,{type:"image/png"}),G=URL.createObjectURL(E);return this.blobUrls.push(G),{payload:h,blob:E,file:M,blobUrl:G}}),s=Math.max(0,c.findIndex(h=>h.payload.shelfToken===r.shelfToken)),l=c[s];this.currentSignature=a,this.activeShelfToken=l.payload.shelfToken,this.itemCount=c.length,this.dismissing=!1,n&&this.tryCopyBlobToClipboard(l.blob);let i=document.createElement("div");i.id=Le;let u=i.attachShadow({mode:"closed"}),g=document.createElement("style");g.textContent=Nt,u.appendChild(g);let p=document.createElement("div");p.className="card",this.cardEl=p;let f=document.createElement("div");f.className="top-row";let b=document.createElement("div");b.className="title-wrap",b.appendChild(It());let T=document.createElement("span");if(T.className="title-text",T.textContent="Ready as png",b.appendChild(T),c.length>1){let h=document.createElement("span");h.className="count-pill",h.textContent=`${s+1}/${c.length}`,b.appendChild(h)}f.appendChild(b);let x=document.createElement("div");if(x.className="top-actions",c.length>1){let h=document.createElement("button");h.type="button",h.className="clear-btn",h.textContent="Clear",h.title="Dismiss all images in stack",h.addEventListener("click",()=>this.dismissAllUser()),x.appendChild(h)}let d=document.createElement("button");d.type="button",d.className="close-btn",d.textContent="\xD7",d.title=c.length>1?"Dismiss this image":"Dismiss",d.addEventListener("click",()=>this.dismissUser("right")),x.appendChild(d),f.appendChild(x),p.appendChild(f);let C=(h,E)=>{p.classList.add("dragging");let M=h.dataTransfer;if(M){M.effectAllowed="copy";try{M.items.clear(),M.items.add(E.file)}catch{}try{M.setData("DownloadURL",`image/png:${E.payload.filename}:${E.blobUrl}`)}catch{}try{M.setData("text/uri-list",E.blobUrl),M.setData("text/plain",E.payload.filename)}catch{}}},y=()=>{p.classList.remove("dragging")},w=document.createElement("div");w.className="thumb-stage",w.draggable=!0;let v=document.createElement("img");v.className="thumb-img",v.src=l.blobUrl,v.alt=l.payload.filename,v.decoding="async",v.draggable=!0,w.appendChild(v);let A=document.createElement("div");A.className="drag-hint",A.textContent="Drag out as png",w.appendChild(A),w.addEventListener("dragstart",h=>C(h,l)),w.addEventListener("dragend",y),p.appendChild(w);let D=document.createElement("div");D.className="meta-row";let O=document.createElement("div");O.className="meta-text";let F=document.createElement("div");F.className="file-name",F.textContent=l.payload.filename,F.title=l.payload.filename;let B=document.createElement("div");B.className="file-stats",B.textContent=`${l.payload.width}\xD7${l.payload.height} \xB7 ${ce(l.payload.bytes)}`,O.appendChild(F),O.appendChild(B),D.appendChild(O);let N=document.createElement("div");N.className="btn-group";let k=document.createElement("button");k.type="button",k.className="mini-btn",k.textContent="Copy",k.addEventListener("click",()=>{this.tryCopyBlobToClipboard(l.blob).then(h=>{k.textContent=h?"Copied":"Copy",window.setTimeout(()=>{k.textContent="Copy"},1400)})});let S=document.createElement("button");S.type="button",S.className="mini-btn",S.textContent="Save",S.addEventListener("click",()=>{this.onDownloadPng(l.payload.shelfToken)}),N.appendChild(k),N.appendChild(S),D.appendChild(N),p.appendChild(D);let _=null;if(c.length>1){_=document.createElement("div"),_.className="stack-strip";for(let h of c){let E=document.createElement("button");E.type="button",E.className=`stack-item ${h.payload.shelfToken===l.payload.shelfToken?"active":""}`,E.title=`${h.payload.filename} \xB7 click to preview or drag out`,E.draggable=!0;let M=document.createElement("img");M.src=h.blobUrl,M.alt=h.payload.filename,M.draggable=!0,E.appendChild(M),E.addEventListener("click",()=>{h.payload.shelfToken!==this.activeShelfToken&&this.onSelectItem(h.payload.shelfToken)}),E.addEventListener("dragstart",G=>{G.stopPropagation(),C(G,h)}),E.addEventListener("dragend",y),_.appendChild(E)}p.appendChild(_)}let z=document.createElement("div");z.className="accent-line",p.appendChild(z),this.attachSwipeToDismiss(p,w,_),u.appendChild(p),(document.documentElement||document.body).appendChild(i),this.host=i,window.addEventListener("pagehide",this.onPageHideBound,{once:!0})}attachSwipeToDismiss(e,n,o){let r=null,a=0,c=0,s=0,l=0,i=0;e.addEventListener("pointerdown",p=>{if(p.button!==0||this.dismissing)return;let f=p.target;f&&(n.contains(f)||o&&o.contains(f)||f instanceof Element&&f.closest("button")||(r=p.pointerId,a=p.clientX,c=p.clientY,s=performance.now(),l=0,i=0,e.setPointerCapture(r),e.classList.add("swiping")))}),e.addEventListener("pointermove",p=>{if(r===null||p.pointerId!==r||this.dismissing)return;let f=p.clientX-a,b=p.clientY-c;l=f,i=b;let T=f>=0?f:f*.2,x=b<=0?b:b*.2,d=Math.min(1,Math.max(T/120,-x/90));e.style.transform=`translate3d(${T}px, ${x}px, 0)`,e.style.opacity=String(Math.max(.25,1-d*.65))});let u=p=>{if(r===null||p.pointerId!==r)return;try{e.releasePointerCapture(r)}catch{}r=null,e.classList.remove("swiping");let f=Math.max(16,performance.now()-s),b=l/f,T=i/f;l>60||l>24&&b>.42?this.dismissUser("right"):i<-50||i<-20&&T<-.42?this.dismissUser("up"):(e.style.transform="",e.style.opacity="")};e.addEventListener("pointerup",u),e.addEventListener("pointercancel",u);let g=0;e.addEventListener("wheel",p=>{if(this.dismissing||Math.abs(p.deltaX)<=Math.abs(p.deltaY)||Math.abs(p.deltaX)<2)return;p.preventDefault(),g+=Math.abs(p.deltaX);let f=Math.min(140,g*.9);if(e.style.transform=`translate3d(${f}px, 0, 0)`,e.style.opacity=String(Math.max(.25,1-f/130*.65)),this.wheelResetTimer!==null&&window.clearTimeout(this.wheelResetTimer),g>=72){g=0,this.dismissUser("right");return}this.wheelResetTimer=window.setTimeout(()=>{g=0,this.dismissing||(e.style.transform="",e.style.opacity="")},160)},{passive:!1})}hideFromRemote(e){e&&this.activeShelfToken&&e!==this.activeShelfToken||this.animateAndCleanup("right",!1)}dismissUser(e){if(this.dismissing)return;let n=this.activeShelfToken;if(this.itemCount>1&&n){this.onDismissShelf(n);return}this.animateAndCleanup(e,!0)}dismissAllUser(){if(this.dismissing)return;this.dismissing=!0,this.onClearAll();let e=this.cardEl;e?(e.style.transform="",e.style.opacity="",e.classList.add("closing"),this.closeTimer=window.setTimeout(()=>this.cleanupLocalDom(),210)):this.cleanupLocalDom()}animateAndCleanup(e,n){if(this.dismissing)return;this.dismissing=!0;let o=this.activeShelfToken;n&&o&&this.onDismissShelf(o);let r=this.cardEl;r?(r.style.transform="",r.style.opacity="",r.classList.add(e==="up"?"closing-up":"closing"),this.closeTimer=window.setTimeout(()=>{this.cleanupLocalDom()},210)):this.cleanupLocalDom()}cleanupLocalDom(){window.removeEventListener("pagehide",this.onPageHideBound),this.closeTimer!==null&&(window.clearTimeout(this.closeTimer),this.closeTimer=null),this.wheelResetTimer!==null&&(window.clearTimeout(this.wheelResetTimer),this.wheelResetTimer=null);for(let n of this.blobUrls)try{URL.revokeObjectURL(n)}catch{}this.blobUrls=[],this.currentSignature=null,this.activeShelfToken=null,this.itemCount=0,this.cardEl=null,this.dismissing=!1,this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(Le);e&&e.remove()}async tryCopyBlobToClipboard(e){try{if(typeof navigator<"u"&&navigator.clipboard&&typeof ClipboardItem<"u")return await navigator.clipboard.write([new ClipboardItem({"image/png":e})]),!0}catch{}return!1}};var pe="extools-toast-host",Lt=`
  :host {
    all: initial;
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 2147483647;
    font-family: ${H};
    pointer-events: none;
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: flex-end;
  }

  .toast {
    pointer-events: auto;
    width: 328px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 13px;
    padding: 12px 14px;
    animation: cc-toast-in 0.24s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.2s ease, transform 0.2s ease, border-color 0.2s ease;
  }

  .toast.closing {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }

  @keyframes cc-toast-in {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .header {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .icon-wrap {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .icon-wrap svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  .spinner-svg {
    animation: cc-spin 0.9s linear infinite;
  }

  @keyframes cc-spin {
    to { transform: rotate(360deg); }
  }

  .check-path {
    stroke-dasharray: 24;
    stroke-dashoffset: 24;
    animation: cc-draw-check 0.32s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  @keyframes cc-draw-check {
    to { stroke-dashoffset: 0; }
  }

  .title-wrap {
    flex: 1;
    min-width: 0;
  }

  .brand {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: rgba(255, 255, 255, 0.72);
    margin-bottom: 1px;
  }

  .label {
    font-size: 13px;
    font-weight: 550;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .action-btn {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.85);
    font-size: 11.5px;
    font-weight: 500;
    padding: 4px 9px;
    border-radius: 7px;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
    flex-shrink: 0;
  }

  .action-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(163, 230, 53, 0.45);
    color: #ffffff;
  }

  .action-btn:active {
    transform: scale(0.96);
  }

  .detail {
    margin-top: 7px;
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.62);
    line-height: 1.35;
    word-break: break-word;
    font-variant-numeric: tabular-nums;
  }

  .detail.error-text {
    color: #fca5a5;
  }

  .progress-row {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-top: 9px;
  }

  .track {
    flex: 1;
    height: 5px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 50%, #a855f7 100%);
    background-size: 180% 100%;
    transition: width 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    animation: cc-bar-flow 2.2s linear infinite;
  }

  .fill.done {
    animation: none;
    background-size: 100% 100%;
  }

  @keyframes cc-bar-flow {
    0% { background-position: 0% 50%; }
    100% { background-position: 180% 50%; }
  }

  .pct {
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    min-width: 32px;
    text-align: right;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`,U="http://www.w3.org/2000/svg";function Rt(t){let e=document.createElementNS(U,"svg");e.setAttribute("viewBox","0 0 20 20"),e.setAttribute("fill","none");let n=document.createElementNS(U,"defs"),o=document.createElementNS(U,"linearGradient"),r=`cc-tg-${t}`;o.setAttribute("id",r),o.setAttribute("x1","0%"),o.setAttribute("y1","0%"),o.setAttribute("x2","100%"),o.setAttribute("y2","100%");let a=document.createElementNS(U,"stop");a.setAttribute("offset","0%"),a.setAttribute("stop-color",t==="error"?"#f87171":"#a3e635");let c=document.createElementNS(U,"stop");if(c.setAttribute("offset","100%"),c.setAttribute("stop-color",t==="error"?"#fb7185":"#2dd4bf"),o.appendChild(a),o.appendChild(c),n.appendChild(o),e.appendChild(n),t==="spinner"){e.setAttribute("class","spinner-svg");let s=document.createElementNS(U,"circle");s.setAttribute("cx","10"),s.setAttribute("cy","10"),s.setAttribute("r","7"),s.setAttribute("stroke","rgba(255,255,255,0.16)"),s.setAttribute("stroke-width","2"),e.appendChild(s);let l=document.createElementNS(U,"path");l.setAttribute("d","M10 3a7 7 0 0 1 7 7"),l.setAttribute("stroke",`url(#${r})`),l.setAttribute("stroke-width","2.2"),l.setAttribute("stroke-linecap","round"),e.appendChild(l)}else if(t==="done"){let s=document.createElementNS(U,"path");s.setAttribute("class","check-path"),s.setAttribute("d","M4.5 10.5L8.2 14.2L15.5 6.5"),s.setAttribute("stroke",`url(#${r})`),s.setAttribute("stroke-width","2.2"),s.setAttribute("stroke-linecap","round"),s.setAttribute("stroke-linejoin","round"),e.appendChild(s)}else if(t==="error"){let s=document.createElementNS(U,"path");s.setAttribute("d","M10 5.5v5.5M10 14.2v.4"),s.setAttribute("stroke",`url(#${r})`),s.setAttribute("stroke-width","2.2"),s.setAttribute("stroke-linecap","round"),e.appendChild(s)}else{let s=document.createElementNS(U,"path");s.setAttribute("d","M6.5 6.5l7 7M13.5 6.5l-7 7"),s.setAttribute("stroke","rgba(255,255,255,0.65)"),s.setAttribute("stroke-width","2"),s.setAttribute("stroke-linecap","round"),e.appendChild(s)}return e}var we=class{constructor(e){this.onCancelJob=e}shadowRoot=null;stackEl=null;toastEls=new Map;dismissTimers=new Map;removeTimers=new Map;ensureHost(){if(this.stackEl&&document.getElementById(pe))return this.stackEl;let e=document.getElementById(pe);e&&e.remove();let n=document.createElement("div");n.id=pe;let o=n.attachShadow({mode:"closed"}),r=document.createElement("style");r.textContent=Lt,o.appendChild(r);let a=document.createElement("div");return a.className="stack",o.appendChild(a),(document.documentElement||document.body).appendChild(n),this.shadowRoot=o,this.stackEl=a,a}update(e){let n=this.ensureHost(),o=this.toastEls.get(e.jobId);o||(o=document.createElement("div"),o.className="toast",o.dataset.jobId=e.jobId,n.appendChild(o),this.toastEls.set(e.jobId,o));let r=this.dismissTimers.get(e.jobId);r!==void 0&&(window.clearTimeout(r),this.dismissTimers.delete(e.jobId));let a=e.phase==="done",c=e.phase==="error",s=e.phase==="cancelled",l=a||c||s;o.classList.remove("closing"),o.textContent="";let i=document.createElement("div");i.className="header";let u=document.createElement("div");if(u.className="icon-wrap",e.accentColor&&/^#[0-9a-f]{6}$/i.test(e.accentColor)){let d=document.createElement("div");d.style.width="14px",d.style.height="14px",d.style.borderRadius="4px",d.style.background=e.accentColor,d.style.border="1px solid rgba(255,255,255,0.35)",u.appendChild(d)}else u.appendChild(Rt(a?"done":c?"error":s?"cancelled":"spinner"));i.appendChild(u);let g=document.createElement("div");g.className="title-wrap";let p=document.createElement("div");p.className="brand",p.textContent=`exTools \xB7 ${e.category||"gif"}`,g.appendChild(p);let f=document.createElement("div");f.className="label",f.textContent=e.label,f.title=e.label,g.appendChild(f),i.appendChild(g);let b=document.createElement("button");b.type="button",b.className="action-btn",l?(b.textContent="Close",b.addEventListener("click",()=>this.dismiss(e.jobId))):(b.textContent="Cancel",b.addEventListener("click",()=>this.onCancelJob(e.jobId))),i.appendChild(b),o.appendChild(i);let T=e.error||e.detail;if(T){let d=document.createElement("div");d.className=`detail ${c?"error-text":""}`,d.textContent=T,o.appendChild(d)}let x=a&&e.category&&(e.category==="link"||e.category==="color"||e.category==="frame");if(!c&&!s&&!x){let d=document.createElement("div");d.className="progress-row";let C=document.createElement("div");C.className="track";let y=document.createElement("div");y.className=`fill ${a?"done":""}`;let w=Math.max(0,Math.min(100,Math.round(e.percent)));y.style.width=`${w}%`,C.appendChild(y);let v=document.createElement("div");v.className="pct",v.textContent=`${w}%`,d.appendChild(C),d.appendChild(v),o.appendChild(d)}if(l){let d=c?8500:a?5e3:2200,C=window.setTimeout(()=>this.dismiss(e.jobId),d);this.dismissTimers.set(e.jobId,C)}}dismiss(e){let n=this.dismissTimers.get(e);n!==void 0&&(window.clearTimeout(n),this.dismissTimers.delete(e));let o=this.removeTimers.get(e);o!==void 0&&(window.clearTimeout(o),this.removeTimers.delete(e));let r=this.toastEls.get(e);if(r){r.classList.add("closing");let a=window.setTimeout(()=>{if(this.removeTimers.delete(e),r.remove(),this.toastEls.delete(e),this.toastEls.size===0&&this.shadowRoot){let c=document.getElementById(pe);c&&c.remove(),this.shadowRoot=null,this.stackEl=null}},190);this.removeTimers.set(e,a)}}dismissAll(){for(let n of this.dismissTimers.values())window.clearTimeout(n);this.dismissTimers.clear();for(let n of this.removeTimers.values())window.clearTimeout(n);this.removeTimers.clear(),this.toastEls.clear();let e=document.getElementById(pe);e&&e.remove(),this.shadowRoot=null,this.stackEl=null}};var Re="extools-video-drop-host",Ft=/\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi)$/i,Bt=/\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i,Gt=`
  :host {
    all: initial;
    position: fixed;
    left: 50%;
    bottom: 26px;
    transform: translateX(-50%);
    z-index: 2147483647;
    font-family: ${H};
    -webkit-font-smoothing: antialiased;
    pointer-events: none;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .tray {
    pointer-events: auto;
    display: flex;
    align-items: stretch;
    gap: 10px;
    animation: cc-drop-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .tray.closing {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
    pointer-events: none;
  }

  .zone {
    pointer-events: auto;
    min-width: 240px;
    max-width: 316px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1.5px dashed rgba(255, 255, 255, 0.24);
    border-radius: 15px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s ease;
  }

  .zone.single {
    width: 320px;
  }

  .zone.over {
    border-style: solid;
    border-color: #2dd4bf;
    transform: scale(1.03);
  }

  .zone.over.compress {
    border-color: #a855f7;
  }

  @keyframes cc-drop-in {
    from {
      opacity: 0;
      transform: translateY(14px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .inner {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 13px 15px;
  }

  .icon-box {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: border-color 0.16s ease, transform 0.18s ease;
  }

  .zone.over .icon-box {
    border-color: rgba(163, 230, 53, 0.55);
    transform: scale(1.06);
  }

  .icon-box svg {
    width: 17px;
    height: 17px;
    display: block;
  }

  .text-col {
    flex: 1;
    min-width: 0;
  }

  .title {
    font-size: 12.5px;
    font-weight: 600;
    color: #ffffff;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .subtitle {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.62);
    white-space: nowrap;
  }

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    .tray,
    .zone,
    .icon-box {
      animation: none !important;
      transition: none !important;
    }
  }
`,$="http://www.w3.org/2000/svg";function Vt(t){let e=document.createElementNS($,"svg");e.setAttribute("viewBox","0 0 20 20"),e.setAttribute("fill","none");let n=document.createElementNS($,"defs"),o=document.createElementNS($,"linearGradient"),r=`cc-drop-grad-${t}`;o.setAttribute("id",r),o.setAttribute("x1","0%"),o.setAttribute("y1","0%"),o.setAttribute("x2","100%"),o.setAttribute("y2","100%");let a=document.createElementNS($,"stop");a.setAttribute("offset","0%"),a.setAttribute("stop-color","#a3e635");let c=document.createElementNS($,"stop");if(c.setAttribute("offset","100%"),c.setAttribute("stop-color",t==="compress"?"#a855f7":"#2dd4bf"),o.appendChild(a),o.appendChild(c),n.appendChild(o),e.appendChild(n),t==="compress"){let s=document.createElementNS($,"path");s.setAttribute("d","M4.5 5.5L8.5 9.5M8.5 9.5H5.5M8.5 9.5V6.5"),s.setAttribute("stroke",`url(#${r})`),s.setAttribute("stroke-width","1.7"),s.setAttribute("stroke-linecap","round"),s.setAttribute("stroke-linejoin","round"),e.appendChild(s);let l=document.createElementNS($,"path");l.setAttribute("d","M15.5 14.5L11.5 10.5M11.5 10.5H14.5M11.5 10.5V13.5"),l.setAttribute("stroke",`url(#${r})`),l.setAttribute("stroke-width","1.7"),l.setAttribute("stroke-linecap","round"),l.setAttribute("stroke-linejoin","round"),e.appendChild(l)}else{let s=document.createElementNS($,"path");s.setAttribute("d","M10 3.5V12.2M10 12.2L6.6 8.8M10 12.2L13.4 8.8"),s.setAttribute("stroke",`url(#${r})`),s.setAttribute("stroke-width","1.8"),s.setAttribute("stroke-linecap","round"),s.setAttribute("stroke-linejoin","round"),e.appendChild(s);let l=document.createElementNS($,"path");l.setAttribute("d","M4 13.8V15.2C4 16 4.6 16.5 5.4 16.5H14.6C15.4 16.5 16 16 16 15.2V13.8"),l.setAttribute("stroke",`url(#${r})`),l.setAttribute("stroke-width","1.8"),l.setAttribute("stroke-linecap","round"),e.appendChild(l)}return e}function Pe(t,e=!1){if(e)return null;let n=t.dataTransfer;if(!n||!(n.types&&Array.from(n.types).includes("Files")))return null;let r=n.items;if(r&&r.length>0){let a=!1,c=!1,s=!1,l=!1;for(let i=0;i<r.length;i++){let u=r[i];u.kind==="file"&&(a=!0,u.type.startsWith("video/")?c=!0:u.type.startsWith("image/")?s=!0:u.type||(l=!0))}if(a)return c&&!s?"video":s&&!c?"image":c||s||l?"unknown":null}return"unknown"}function Ht(t){let e=t.dataTransfer?.files;if(!e||e.length===0)return null;for(let n=0;n<e.length;n++){let o=e[n];if(o.size>0&&o.size<=314572800&&(o.type.startsWith("video/")||Ft.test(o.name)))return o}return null}function Ut(t){let e=t.dataTransfer?.files;if(!e||e.length===0)return null;for(let n=0;n<e.length;n++){let o=e[n];if(o.size>0&&o.size<=52428800&&(o.type.startsWith("image/")||Bt.test(o.name)))return o}return null}var Ce=class{constructor(e,n,o){this.onVideoDropped=e;this.onImageDropped=n;this.onUnsupportedFile=o}host=null;trayEl=null;activeKind=null;imageCompressCapMb=10;watchdogTimer=null;hideAnimTimer=null;closing=!1;setImageCompressCapMb(e){Number.isFinite(e)&&e>=1&&e<=50&&(this.imageCompressCapMb=Math.round(e))}show(e="video"){if(this.resetWatchdog(),this.host&&document.getElementById(Re)&&!this.closing&&this.activeKind===e)return;this.removeImmediate();let n=document.createElement("div");n.id=Re;let o=n.attachShadow({mode:"closed"}),r=document.createElement("style");r.textContent=Gt,o.appendChild(r);let a=document.createElement("div");a.className="tray";let c=l=>{let i=document.createElement("div");i.className=`zone${l.single?" single":""}${l.compressStyle?" compress":""}`;let u=document.createElement("div");u.className="inner";let g=document.createElement("div");g.className="icon-box",g.appendChild(Vt(l.icon)),u.appendChild(g);let p=document.createElement("div");p.className="text-col";let f=document.createElement("div");f.className="title",f.textContent=l.idleTitle;let b=document.createElement("div");b.className="subtitle",b.textContent=l.subtitle,p.appendChild(f),p.appendChild(b),u.appendChild(p),i.appendChild(u);let T=document.createElement("div");T.className="accent-line",i.appendChild(T);let x=0;return i.addEventListener("dragenter",d=>{d.preventDefault(),d.stopPropagation(),x++,i.classList.add("over"),f.textContent=l.hoverTitle,this.resetWatchdog()}),i.addEventListener("dragover",d=>{d.preventDefault(),d.stopPropagation(),d.dataTransfer&&(d.dataTransfer.dropEffect="copy"),i.classList.add("over"),this.resetWatchdog()}),i.addEventListener("dragleave",d=>{d.stopPropagation(),x=Math.max(0,x-1),x===0&&(i.classList.remove("over"),f.textContent=l.idleTitle)}),i.addEventListener("drop",d=>{d.preventDefault(),d.stopPropagation(),x=0;let C=Ht(d),y=C?null:Ut(d),w=d.dataTransfer?.files?.[0];this.hide(),C?this.onVideoDropped(C):y?this.onImageDropped(y,l.imageMode):w&&this.onUnsupportedFile&&this.onUnsupportedFile(w.name||"file")}),i},s=this.imageCompressCapMb;e==="video"?a.appendChild(c({icon:"arrow",idleTitle:"Drop video to convert to gif",hoverTitle:"Release to convert to gif",subtitle:"mp4, mov, webm \xB7 original size \xB7 under 50mb",single:!0,imageMode:"png"})):e==="image"?(a.appendChild(c({icon:"arrow",idleTitle:"Convert to png",hoverTitle:"Release for lossless png",subtitle:"Save png & add to top-right dock",imageMode:"png"})),a.appendChild(c({icon:"compress",idleTitle:`Compress under ${s}mb`,hoverTitle:`Release to fit under ${s}mb`,subtitle:"Auto-shrink & download locally",compressStyle:!0,imageMode:"compress"}))):(a.appendChild(c({icon:"arrow",idleTitle:"Drop video or image",hoverTitle:"Release to convert",subtitle:"Video \u2192 gif (<50mb) \xB7 Image \u2192 png",imageMode:"png"})),a.appendChild(c({icon:"compress",idleTitle:`Compress image (<${s}mb)`,hoverTitle:`Release to fit under ${s}mb`,subtitle:"Auto-shrink large images locally",compressStyle:!0,imageMode:"compress"}))),o.appendChild(a),(document.documentElement||document.body).appendChild(n),this.host=n,this.trayEl=a,this.activeKind=e,this.closing=!1}hide(){if(this.clearWatchdog(),!this.host||this.closing)return;this.closing=!0;let e=this.trayEl;e?(e.classList.add("closing"),this.hideAnimTimer=window.setTimeout(()=>this.removeImmediate(),190)):this.removeImmediate()}resetWatchdog(){this.clearWatchdog(),this.watchdogTimer=window.setTimeout(()=>{this.hide()},450)}clearWatchdog(){this.watchdogTimer!==null&&(window.clearTimeout(this.watchdogTimer),this.watchdogTimer=null)}removeImmediate(){this.clearWatchdog(),this.hideAnimTimer!==null&&(window.clearTimeout(this.hideAnimTimer),this.hideAnimTimer=null),this.closing=!1,this.trayEl=null,this.activeKind=null,this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(Re);e&&e.remove()}};var me=new Map;function tt(t,e,n){if(n instanceof HTMLVideoElement)return{video:n,isOverlayHit:!1};if(n instanceof Element){let s=n.closest("video");if(s instanceof HTMLVideoElement)return{video:s,isOverlayHit:!1}}let o=document.elementsFromPoint(t,e);for(let s of o)if(s instanceof HTMLVideoElement)return{video:s,isOverlayHit:!0};let r=Array.from(document.querySelectorAll("video")),a=null,c=1/0;for(let s of r){let l=s.getBoundingClientRect();if(!(l.width<20||l.height<20)&&t>=l.left&&t<=l.right&&e>=l.top&&e<=l.bottom){let i=l.width*l.height;i<c&&(c=i,a=s)}}return{video:a,isOverlayHit:a!==null}}function Fe(t,e){if(t){if(t.currentSrc)return t.currentSrc;if(t.src)return t.src;let n=t.querySelector("source[src]");if(n){let o=n.getAttribute("src");if(o)try{return new URL(o,document.baseURI).href}catch{return o}}}return e}function $t(t){if(!(t.readyState<2||t.videoWidth===0||t.videoHeight===0))try{let n=Math.min(1,320/t.videoWidth),o=Math.max(2,Math.round(t.videoWidth*n)),r=Math.max(2,Math.round(t.videoHeight*n)),a=document.createElement("canvas");a.width=o,a.height=r;let c=a.getContext("2d");return c?(c.drawImage(t,0,0,o,r),a.toDataURL("image/jpeg",.78)):void 0}catch{return}}function nt(t,e){let n=Fe(t,e),o=window.location.href;if(!t)return{found:!!n,srcUrl:n,pageUrl:o,duration:0,width:640,height:360,currentTime:0,isBlob:!!n?.startsWith("blob:"),suggestedFilename:Ie(n,o)};let r=Number.isFinite(t.duration)&&t.duration>0?t.duration:0;return{found:!0,srcUrl:n,pageUrl:o,duration:r,width:t.videoWidth||Math.round(t.clientWidth)||640,height:t.videoHeight||Math.round(t.clientHeight)||360,currentTime:Number.isFinite(t.currentTime)?t.currentTime:0,isBlob:!!n?.startsWith("blob:"),posterUrl:t.poster||void 0,suggestedFilename:Ie(n,o),previewDataUrl:$t(t)}}async function ot(t,e){let n=Fe(t,e),o=window.location.href,r=t&&Number.isFinite(t.currentTime)?Math.max(0,t.currentTime):0,a=de(n,o).replace(/\.png$/i,`_frame_${Math.round(r*10)}ds.png`);if(!t||t.readyState<2||t.videoWidth===0||t.videoHeight===0)return{ok:!1,srcUrl:n,currentTime:r,suggestedFilename:a,tainted:!!n,error:"Video frame is not ready yet."};try{let s=t.videoWidth,l=t.videoHeight,i=Math.min(1,4096/Math.max(s,l)),u=Math.max(1,Math.round(s*i)),g=Math.max(1,Math.round(l*i)),p=document.createElement("canvas");p.width=u,p.height=g;let f=p.getContext("2d");if(!f)return{ok:!1,srcUrl:n,currentTime:r,suggestedFilename:a,error:"Canvas unavailable"};f.drawImage(t,0,0,u,g);let b=await new Promise(x=>p.toBlob(d=>x(d),"image/png"));return p.width=0,p.height=0,b?{ok:!0,pngBase64:await Oe(b),width:u,height:g,srcUrl:n,currentTime:r,suggestedFilename:a}:{ok:!1,srcUrl:n,currentTime:r,suggestedFilename:a,tainted:!0,error:"Could not read frame pixels."}}catch{return{ok:!1,srcUrl:n,currentTime:r,suggestedFilename:a,tainted:!0,error:"Video canvas is cross-origin protected."}}}function Oe(t){return new Promise((e,n)=>{let o=new FileReader;o.onloadend=()=>{let r=typeof o.result=="string"?o.result:"",a=r.indexOf(",");e(a>=0?r.slice(a+1):r)},o.onerror=()=>n(new Error("Failed to read captured video bytes")),o.readAsDataURL(t)})}function Wt(){let t=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"];for(let e of t)if(typeof MediaRecorder<"u"&&MediaRecorder.isTypeSupported(e))return e;return""}function rt(t){let e=me.get(t);e&&(e(),me.delete(t))}async function it(t,e,n,o){let r=Fe(e,o);if(!!r&&(r.startsWith("blob:")||$e(r,window.location.href))&&r)try{let y=await fetch(r,{credentials:r.startsWith("blob:")?"omit":"same-origin"}),w=y.headers.get("content-type");if(y.ok&&We(w)){let v=await y.blob(),A=Math.floor(73400320*3/4);if(v.size>0&&v.size<=A){let D=await Oe(v);return{ok:!0,mimeType:v.type||"video/mp4",base64Data:D}}}}catch{}if(!e)return{ok:!1,error:"Could not locate the video element on this page."};let c=e.captureStream||e.mozCaptureStream;if(typeof c!="function"||typeof MediaRecorder>"u")return{ok:!1,error:"This browser or video stream does not allow in-page stream capture."};let s=e.currentTime,l=e.paused,i=e.muted,u=e.loop,g=Number.isFinite(e.duration)&&e.duration>0?e.duration:10,p=Math.max(0,Math.min(g-.1,n.startTimeSec||0)),f=n.endTimeSec&&n.endTimeSec>p?Math.min(g,n.endTimeSec):Math.min(g,p+30),b=Math.max(300,Math.round((f-p)*1e3)),T=!1,x=null,d=null,C=()=>{d!==null&&(window.clearTimeout(d),d=null),e.loop=u,e.muted=i;try{e.currentTime=s}catch{}l?e.pause():e.play().catch(()=>{})};try{e.loop=!1,e.muted=!0,e.currentTime=p,await new Promise(k=>{let S=!1,_=()=>{S||(S=!0,window.clearTimeout(z),e.removeEventListener("seeked",_),k())},z=window.setTimeout(_,800);e.addEventListener("seeked",_,{once:!0})});let y=c.call(e),w=y.getVideoTracks(),v=()=>{for(let k of y.getTracks())try{k.stop()}catch{}};if(w.length===0)return v(),C(),{ok:!1,error:"Video stream has no capturable video track (possibly protected)."};let A=new MediaStream(w),D=Wt();x=D?new MediaRecorder(A,{mimeType:D,videoBitsPerSecond:4e6}):new MediaRecorder(A);let O=[];x.ondataavailable=k=>{k.data&&k.data.size>0&&O.push(k.data)};let F=new Promise((k,S)=>{if(!x){S(new Error("Recorder unavailable"));return}x.onstop=()=>{if(T){S(new Error("Capture cancelled"));return}k(new Blob(O,{type:D||"video/webm"}))},x.onerror=()=>S(new Error("MediaRecorder failed while capturing video"))});me.set(t,()=>{T=!0,x&&x.state!=="inactive"&&x.stop(),v(),C()}),x.start(250),await e.play(),await new Promise(k=>{let S=!1,_=()=>{S||(S=!0,d!==null&&(window.clearTimeout(d),d=null),e.removeEventListener("ended",_),x&&x.state!=="inactive"&&x.stop(),k())};e.addEventListener("ended",_,{once:!0}),d=window.setTimeout(_,b+120)});let B=await F;if(me.delete(t),v(),C(),B.size===0)return{ok:!1,error:"Captured video stream was empty (possibly protected)."};let N=await Oe(B);return{ok:!0,mimeType:B.type||"video/webm",base64Data:N}}catch(y){return me.delete(t),C(),{ok:!1,error:y instanceof Error?y.message:"Unable to capture video from this page (may be protected)."}}}var Se=null,at=null,P=!1,Te=!0,ke=!1;function Be(){let t=Se?.deref()??null;return t&&!t.isConnected?(Se=null,null):t}var st=3*1024*1024;function ie(){if(P)return!1;try{return!!(typeof chrome<"u"&&chrome.runtime&&chrome.runtime.id)}catch{return!1}}function J(){P||(P=!0,Se=null,document.removeEventListener("mousedown",bt,!0),document.removeEventListener("contextmenu",xt,!0),document.removeEventListener("copy",vt,!0),document.removeEventListener("visibilitychange",Et),window.removeEventListener("dragstart",mt,!0),window.removeEventListener("dragenter",ut,!0),window.removeEventListener("dragover",ft,!0),window.removeEventListener("dragleave",gt,!0),window.removeEventListener("drop",re,!1),window.removeEventListener("dragend",re,!0),window.removeEventListener("blur",re),Y.hide(),pt.closePrompt(),dt.close(),q.dismissAll(),ue.dispose())}function lt(t){if(!ie())return J(),Promise.resolve(null);try{return chrome.runtime.sendMessage(t).then(e=>e,()=>(ie()||J(),null))}catch{return J(),Promise.resolve(null)}}function R(t){lt(t)}async function ct(t){try{if(navigator.clipboard&&typeof navigator.clipboard.writeText=="function")return await navigator.clipboard.writeText(t),!0}catch{}try{let e=document.createElement("textarea");e.value=t,e.style.position="fixed",e.style.opacity="0",e.style.pointerEvents="none",(document.body||document.documentElement).appendChild(e),e.select();let n=document.execCommand("copy");return e.remove(),n}catch{return!1}}var q=new we(t=>{R({type:"CANCEL_JOB",jobId:t})}),dt=new ye,pt=new ve((t,e)=>{ct(t),R({type:"COLOR_PICKED",hex:t,rgb:e}),q.update({jobId:`color_${Date.now().toString(36)}`,category:"color",accentColor:t,phase:"done",percent:100,label:`Copied ${t}`,detail:e||"Copied hex color to clipboard"})},t=>{q.update({jobId:`color_err_${Date.now().toString(36)}`,category:"color",phase:"error",percent:0,label:"Color picker unavailable",error:t})}),ue=new Ee(t=>{R({type:"DOWNLOAD_SHELF_PNG",shelfToken:t})},t=>{R({type:"DISMISS_IMAGE_SHELF",shelfToken:t})},t=>{R({type:"SELECT_SHELF_ITEM",shelfToken:t})},()=>{R({type:"CLEAR_ALL_IMAGE_SHELF"})});async function jt(t){if(!ie()){J();return}let e;try{e=chrome.runtime.connect({name:Ue})}catch{J();return}let n=!1;e.onDisconnect.addListener(()=>{n=!0});let o=r=>{n||e.postMessage(r)};try{o({type:"DROP_VIDEO_START",filename:t.name||"dropped_video.mp4",mimeType:t.type||"video/mp4",totalBytes:t.size});for(let r=0;r<t.size;r+=st){if(n||P)return;let a=t.slice(r,Math.min(t.size,r+st)),c=await Ge(a);o({type:"DROP_VIDEO_CHUNK",base64Chunk:c})}!n&&!P&&o({type:"DROP_VIDEO_END"})}catch{try{e.disconnect()}catch{}}}async function Yt(t,e){if(!ie()){J();return}try{let n=await Ge(t);R({type:"DROP_IMAGE_BASE64",mode:e,mimeType:t.type||"image/png",base64Data:n,filename:t.name||"dropped_image.png"})}catch{q.update({jobId:`drop_img_err_${Date.now().toString(36)}`,category:"image",phase:"error",percent:0,label:"Could not read image",error:`Failed to read ${t.name||"dropped image"}.`})}}var Y=new Ce(t=>{jt(t)},(t,e)=>{Yt(t,e)},t=>{q.update({jobId:`drop_err_${Date.now().toString(36)}`,category:"media",phase:"error",percent:0,label:"Unsupported file dropped",error:`${t} is not a supported video or image.`})});function mt(){ke=!0,Y.hide()}function ut(t){if(!t.isTrusted||P||!Te)return;let e=Pe(t,ke);e&&Y.show(e)}function ft(t){if(!t.isTrusted||P||!Te)return;let e=Pe(t,ke);e&&Y.show(e)}function gt(t){P||t.relatedTarget===null&&t.clientX<=0&&t.clientY<=0&&Y.hide()}function re(){ke=!1,Y.hide()}function ht(t){let{video:e,isOverlayHit:n}=tt(t.clientX,t.clientY,t.target);Se=e?new WeakRef(e):null,at!==n&&(at=n,R({type:"CONTEXT_TARGET_HINT",hasOverlayVideo:n}))}function bt(t){!t.isTrusted||P||t.button===2&&ht(t)}function xt(t){!t.isTrusted||P||ht(t)}function Ge(t){return new Promise((e,n)=>{let o=new FileReader;o.onloadend=()=>{let r=typeof o.result=="string"?o.result:"",a=r.indexOf(",");e(a>=0?r.slice(a+1):r)},o.onerror=()=>n(new Error("Failed to read file")),o.readAsDataURL(t)})}function Kt(){let t=window.getSelection();if(!t||t.rangeCount===0)return null;let e=t.anchorNode;if(e instanceof HTMLImageElement)return e;if(e instanceof Element){let n=e.querySelector("img");if(n)return n}try{let o=t.getRangeAt(0).cloneContents().querySelector("img");if(o instanceof HTMLImageElement&&(o.currentSrc||o.src))return o}catch{}return null}function vt(t){if(!t.isTrusted||P)return;let e=t.clipboardData?.items;if(e)for(let o=0;o<e.length;o++){let r=e[o];if(r.type.startsWith("image/")){let a=r.getAsFile();if(a&&a.size>0){Ge(a).then(c=>{R({type:"IMAGE_COPIED_BASE64",mimeType:a.type||"image/png",base64Data:c,suggestedFilename:a.name||void 0})}).catch(()=>{});return}}}let n=(document.activeElement instanceof HTMLImageElement?document.activeElement:null)||Kt();if(n){let o=n.currentSrc||n.src;if(o)if(o.startsWith("data:image/")){let r=o.indexOf(",");if(r>0){let a=o.slice(5,r).split(";")[0]||"image/png";R({type:"IMAGE_COPIED_BASE64",mimeType:a,base64Data:o.slice(r+1),suggestedFilename:de(void 0,window.location.href)})}}else/^https?:\/\//i.test(o)&&R({type:"IMAGE_COPIED_BY_URL",imageUrl:o,suggestedFilename:de(o,window.location.href)})}}function yt(){P||lt({type:"GET_CONTENT_BOOTSTRAP"}).then(t=>{t&&(t.state&&(t.state.items.length>0?ue.show(t.state,!1):ue.hideFromRemote()),typeof t.dropZoneEnabled=="boolean"&&(Te=t.dropZoneEnabled,Te||Y.hide()),typeof t.imageCompressCapMb=="number"&&Y.setImageCompressCapMb(t.imageCompressCapMb))})}function Et(){document.visibilityState==="visible"&&yt()}document.addEventListener("mousedown",bt,{capture:!0,passive:!0});document.addEventListener("contextmenu",xt,{capture:!0,passive:!0});document.addEventListener("copy",vt,{capture:!0,passive:!0});ie()&&chrome.runtime.onMessage.addListener((t,e,n)=>{if(!t||typeof t!="object"||!ie())return!1;try{if(!ze(e,chrome.runtime.id,chrome.runtime.getURL("")))return!1}catch{return J(),!1}switch(t.type){case"INSPECT_RIGHT_CLICKED_VIDEO":{let o=nt(Be(),t.fallbackSrcUrl);return n(o),!1}case"CAPTURE_VIDEO_FRAME_IN_PAGE":return ot(Be(),t.fallbackSrcUrl).then(o=>{try{n(o)}catch{}}),!0;case"OPEN_CUSTOM_GIF_MODAL":{let o=t.modalToken;return dt.open(t.metadata,t.settings,r=>{R({type:"START_CUSTOM_GIF_JOB",modalToken:o,options:r})}),n({ok:!0}),!1}case"JOB_PROGRESS_UPDATE":return q.update(t.update),!1;case"SHOW_IMAGE_SHELF":return ue.show(t.state,t.writeToClipboard),n({ok:!0}),!1;case"HIDE_IMAGE_SHELF":return ue.hideFromRemote(t.shelfToken),n({ok:!0}),!1;case"COPY_TEXT_TO_CLIPBOARD":return ct(t.text).then(o=>{q.update({jobId:`copy_${Date.now().toString(36)}`,category:t.category??"link",accentColor:t.accentColor,phase:o?"done":"error",percent:o?100:0,label:o?t.label:"Could not copy to clipboard",detail:o?t.detail:void 0,error:o?void 0:"Clipboard write was blocked on this page."})}),n({ok:!0}),!1;case"OPEN_EYE_DROPPER":return pt.start(),n({ok:!0}),!1;case"CAPTURE_VIDEO_IN_PAGE":return it(t.jobId,Be(),t.options,t.fallbackSrcUrl).then(o=>{try{n(o)}catch{}}),!0;case"CANCEL_IN_PAGE_CAPTURE":return rt(t.jobId),!1;default:return!1}});window===window.top&&(yt(),document.addEventListener("visibilitychange",Et),window.addEventListener("dragstart",mt,{capture:!0,passive:!0}),window.addEventListener("dragenter",ut,{capture:!0,passive:!0}),window.addEventListener("dragover",ft,{capture:!0,passive:!0}),window.addEventListener("dragleave",gt,{capture:!0,passive:!0}),window.addEventListener("drop",re,{capture:!1,passive:!0}),window.addEventListener("dragend",re,{capture:!0,passive:!0}),window.addEventListener("blur",re,{passive:!0}));})();
