"use strict";(()=>{var et="extools-drop-video";function tt(t,e,n){return t.id!==e||t.tab!==void 0?!1:t.url===void 0||t.url.startsWith(n)}function nt(t,e){if(!t||!e)return!1;try{let n=new URL(t),o=new URL(e);return n.origin!=="null"&&n.origin===o.origin}catch{return!1}}function ot(t){if(!t)return!0;let e=t.split(";")[0].trim().toLowerCase();return!!(!e||e.startsWith("video/")||e==="application/octet-stream"||e==="binary/octet-stream"||e==="application/mp4"||e==="application/ogg")}var it="extools_settings_v1";var Vt=/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;var B={enabledActions:{"video-save-gif":!0,"video-save-gif-capped":!0,"video-save-gif-custom":!0,"video-grab-frame":!0,"image-copy-png":!0,"image-save-png":!0,"image-save-jpg":!0,"utility-clean-link":!0,"utility-pick-color":!0},gifDefaults:{fps:15,maxWidth:640,maxColors:256,dither:!0,maxDurationSec:30,sizeCapMb:50},imageShelf:{enabled:!0,compressCapMb:10},detectOverlayVideos:!0,enableVideoDropZone:!0,enableCtrlRightClick:!0};function ae(t,e,n,o){let i=Number(t);return Number.isFinite(i)?Math.max(e,Math.min(n,Math.round(i))):o}function Gt(t){if(!t||typeof t!="object")return structuredClone(B);let e=t.enabledActions,n={...B.enabledActions};if(e&&typeof e=="object")for(let[s,c]of Object.entries(e))typeof c=="boolean"&&/^[a-z0-9_-]{1,64}$/i.test(s)&&(n[s]=c);let o=t.gifDefaults,i=t.imageShelf;return{enabledActions:n,gifDefaults:{fps:ae(o?.fps,5,24,B.gifDefaults.fps),maxWidth:ae(o?.maxWidth,0,1920,B.gifDefaults.maxWidth),maxColors:ae(o?.maxColors,16,256,B.gifDefaults.maxColors),dither:typeof o?.dither=="boolean"?o.dither:B.gifDefaults.dither,maxDurationSec:ae(o?.maxDurationSec,0,300,B.gifDefaults.maxDurationSec),sizeCapMb:ae(o?.sizeCapMb,1,500,B.gifDefaults.sizeCapMb)},imageShelf:{enabled:typeof i?.enabled=="boolean"?i.enabled:B.imageShelf.enabled,compressCapMb:ae(i?.compressCapMb,1,50,B.imageShelf.compressCapMb)},detectOverlayVideos:typeof t.detectOverlayVideos=="boolean"?t.detectOverlayVideos:B.detectOverlayVideos,enableVideoDropZone:typeof t.enableVideoDropZone=="boolean"?t.enableVideoDropZone:B.enableVideoDropZone,enableCtrlRightClick:typeof t.enableCtrlRightClick=="boolean"?t.enableCtrlRightClick:B.enableCtrlRightClick}}function at(t){let e=(n,o)=>{if(o==="sync"&&n[it]){let i=Gt(n[it].newValue);t(i)}};return chrome.storage.onChanged.addListener(e),()=>chrome.storage.onChanged.removeListener(e)}function Q(t){if(!Number.isFinite(t)||t<0)return"0 b";if(t<1024)return`${Math.round(t)} b`;let e=t/1024;return e<1024?`${e.toFixed(1)} kb`:`${(e/1024).toFixed(2)} mb`}function rt(t,e="file"){let n=String(t||"").replace(/[<>:"/\\|?*\u0000-\u001F\u007F]/g,"_").replace(/\.\.+/g,"_").replace(/\s+/g,"_").replace(/_+/g,"_").replace(/^[_.-]+|[_.-]+$/g,"").slice(0,80);return(!n||Vt.test(n))&&(n=e),n}function st(t,e,n="clip"){let o=[t,e].filter(Boolean);for(let i of o)try{let s=new URL(i);if(s.protocol==="blob:"||s.protocol==="data:")continue;let c=s.pathname.split("/").filter(Boolean),r=c[c.length-1];if(r){let a=decodeURIComponent(r).replace(/\.[a-z0-9]{1,6}$/i,""),m=rt(a,"");if(m&&m.length>=2&&!/^(index|watch|embed|video|media|image|img)$/i.test(m))return m}let l=s.hostname.replace(/^www\./,"").split(".")[0];if(l)return`${rt(l,n)}_${Date.now().toString(36)}`}catch{}return`${n}_${Date.now().toString(36)}`}function Ge(t,e){return`${st(t,e,"clip")}.gif`}function se(t,e){return`${st(t,e,"image")}.png`}var G='system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';var lt="extools-eyedropper-host";function zt(){let t=window.EyeDropper;return typeof t=="function"?t:null}function $t(t){let e=t.replace(/^#/,"");if(!/^[0-9a-f]{6}$/i.test(e))return"";let n=parseInt(e.slice(0,2),16),o=parseInt(e.slice(2,4),16),i=parseInt(e.slice(4,6),16);return`rgb(${n}, ${o}, ${i})`}var Ut=`
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    font-family: ${G};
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
`,Ae=class{constructor(e,n){this.onPicked=e;this.onError=n}host=null;onKeyBound=null;async start(){this.closePrompt();let e=zt();if(!e){this.onError("Color picker is not supported in this browser.");return}try{let o=await new e().open();this.handleResult(o.sRGBHex)}catch(n){if((n instanceof DOMException?n.name:"")==="AbortError")return;this.showGesturePill(e)}}handleResult(e){let n=e.trim().toLowerCase(),o=$t(n);this.onPicked(n,o)}showGesturePill(e){this.closePrompt();let n=document.createElement("div");n.id=lt;let o=n.attachShadow({mode:"closed"}),i=document.createElement("style");i.textContent=Ut,o.appendChild(i);let s=document.createElement("div");s.className="pill";let c=document.createElement("span");c.className="hint",c.textContent="Ready to sample a color";let r=document.createElement("button");r.type="button",r.className="pick-btn",r.textContent="Open eyedropper",r.addEventListener("click",()=>{this.closePrompt(),new e().open().then(m=>this.handleResult(m.sRGBHex)).catch(m=>{m instanceof DOMException&&m.name==="AbortError"||this.onError("Could not open eyedropper on this page.")})});let l=document.createElement("button");l.type="button",l.className="close-btn",l.textContent="\xD7",l.title="Cancel",l.addEventListener("click",()=>this.closePrompt()),s.appendChild(c),s.appendChild(r),s.appendChild(l),o.appendChild(s),(document.documentElement||document.body).appendChild(n),this.host=n,this.onKeyBound=a=>{a.key==="Escape"&&this.closePrompt()},window.addEventListener("keydown",this.onKeyBound,!0)}closePrompt(){this.onKeyBound&&(window.removeEventListener("keydown",this.onKeyBound,!0),this.onKeyBound=null),this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(lt);e&&e.remove()}};function dt(t,e=1,n="normal"){let o=Math.max(.1,t),i=Math.max(.25,Math.min(4,Number.isFinite(e)?e:1)),s=Math.max(.1,o/i);return n==="boomerang"?s*2:s}function Wt(t){return t<=32?.2:t<=64?.28:t<=128?.36:.45}function pt(t,e,n,o,i){let s=Math.max(1,Math.round(Math.max(.1,n)*o));return Math.round(t*e*s*Wt(i))}function ct(t){let e=Math.round(t);return e%2===0?e:Math.max(2,e-1)}function mt(t,e,n){let o=Math.max(2,t),s=Math.max(2,e)/o,c=Math.max(96,Math.min(o,n)),r=ct(c),l=Math.max(54,ct(r*s));return{width:r,height:l}}var ut="extools-custom-modal-host",jt=`
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: ${G};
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
`,le="http://www.w3.org/2000/svg";function Yt(){let t=document.createElementNS(le,"svg");t.setAttribute("viewBox","0 0 20 20"),t.setAttribute("fill","none");let e=document.createElementNS(le,"defs"),n=document.createElementNS(le,"linearGradient");n.setAttribute("id","cc-modal-grad"),n.setAttribute("x1","0%"),n.setAttribute("y1","0%"),n.setAttribute("x2","100%"),n.setAttribute("y2","100%");let o=document.createElementNS(le,"stop");o.setAttribute("offset","0%"),o.setAttribute("stop-color","#a3e635");let i=document.createElementNS(le,"stop");i.setAttribute("offset","100%"),i.setAttribute("stop-color","#2dd4bf"),n.appendChild(o),n.appendChild(i),e.appendChild(n),t.appendChild(e);let s=document.createElementNS(le,"path");return s.setAttribute("d","M6.5 4.8L15.2 10L6.5 15.2V4.8Z"),s.setAttribute("fill","url(#cc-modal-grad)"),t.appendChild(s),t}var _e=class{host=null;onKeyDownBound=null;open(e,n,o){this.close();let i=document.createElement("div");i.id=ut;let s=i.attachShadow({mode:"closed"}),c=document.createElement("style");c.textContent=jt,s.appendChild(c);let r=e.duration>0?e.duration:15,l=n.gifDefaults.maxDurationSec>0?Math.min(r,n.gifDefaults.maxDurationSec):r,a={startSec:0,endSec:Number(l.toFixed(1)),speed:1,playbackMode:"normal",fps:n.gifDefaults.fps,maxWidth:n.gifDefaults.maxWidth,maxColors:n.gifDefaults.maxColors,dither:n.gifDefaults.dither,sizeCapMode:"50",customMb:n.gifDefaults.sizeCapMb||50,filename:e.suggestedFilename||"clip.gif"},m=document.createElement("div");m.className="backdrop",m.addEventListener("click",u=>{u.target===m&&this.close()});let h=document.createElement("div");h.className="modal",h.setAttribute("role","dialog"),h.setAttribute("aria-label","Save as gif (custom)");let d=document.createElement("div");d.className="top-bar";let f=document.createElement("div");f.className="title-group";let x=document.createElement("div");x.className="logo-badge",x.appendChild(Yt());let S=document.createElement("div"),b=document.createElement("h2");b.textContent="Save as gif (custom)";let p=document.createElement("div");p.className="subtitle",p.textContent="Trim, adjust speed or loop mode, and set a file-size cap",S.appendChild(b),S.appendChild(p),f.appendChild(x),f.appendChild(S),d.appendChild(f);let y=document.createElement("button");y.type="button",y.className="close-btn",y.textContent="\xD7",y.addEventListener("click",()=>this.close()),d.appendChild(y),h.appendChild(d);let v=document.createElement("div");if(v.className="preview-card",e.previewDataUrl){let u=document.createElement("img");u.className="thumb",u.src=e.previewDataUrl,u.alt="Video preview",v.appendChild(u)}else{let u=document.createElement("div");u.className="thumb-placeholder",u.textContent="video",v.appendChild(u)}let k=document.createElement("div");k.className="meta-info";let E=document.createElement("div");E.style.fontSize="12.5px",E.style.fontWeight="550",E.style.whiteSpace="nowrap",E.style.overflow="hidden",E.style.textOverflow="ellipsis",E.textContent=e.suggestedFilename,k.appendChild(E);let I=document.createElement("div");I.className="meta-pills";let N=document.createElement("span");N.className="pill",N.textContent=`${e.width}\xD7${e.height}`,I.appendChild(N);let P=document.createElement("span");if(P.className="pill",P.textContent=e.duration>0?`${e.duration.toFixed(1)}s`:"Live stream",I.appendChild(P),e.isBlob){let u=document.createElement("span");u.className="pill",u.textContent="Stream capture",I.appendChild(u)}k.appendChild(I),v.appendChild(k),h.appendChild(v);let L=document.createElement("div");L.className="estimate-bar";let w=document.createElement("span");w.style.color="rgba(255, 255, 255, 0.62)";let D=document.createElement("span");D.className="estimate-value",L.appendChild(w),L.appendChild(D);let A=()=>{if(a.sizeCapMode==="none")return;let u=a.sizeCapMode==="custom"?Math.max(.5,a.customMb):Number(a.sizeCapMode);return Math.round(u*1024*1024)},M=()=>{let u=Math.max(.1,a.endSec-a.startSec),Te=dt(u,a.speed,a.playbackMode),He=a.maxWidth>0?a.maxWidth:Math.min(e.width,1280),re=mt(e.width,e.height,He),X=pt(re.width,re.height,Te,a.fps,a.maxColors),q=A(),Me=a.playbackMode!=="normal"?` \xB7 ${a.playbackMode}`:"",fe=a.speed!==1?` \xB7 ${a.speed}\xD7`:"";w.textContent=`${Te.toFixed(1)}s \xB7 ${re.width}\xD7${re.height} \xB7 ${a.fps} fps${fe}${Me}`,q&&X>q?(D.className="estimate-value capped",D.textContent=`Auto-fit < ${Q(q)}`):(D.className="estimate-value",D.textContent=`~${Q(X)}`)},T=document.createElement("div");T.className="section";let O=document.createElement("div");O.className="section-head";let g=document.createElement("label");g.textContent="Trim range (seconds)",O.appendChild(g);let C=document.createElement("div");if(C.style.display="flex",C.style.gap="10px",e.currentTime>.2){let u=document.createElement("button");u.type="button",u.className="quick-link",u.textContent=`Start @ ${e.currentTime.toFixed(1)}s`,u.addEventListener("click",()=>{a.startSec=Number(e.currentTime.toFixed(1)),a.endSec<=a.startSec+.5&&(a.endSec=Number(Math.min(r,a.startSec+10).toFixed(1))),H.value=String(a.startSec),V.value=String(a.endSec),M()}),C.appendChild(u)}let _=document.createElement("button");_.type="button",_.className="quick-link",_.textContent="Full video",_.addEventListener("click",()=>{a.startSec=0,a.endSec=Number(r.toFixed(1)),H.value="0",V.value=String(a.endSec),M()}),C.appendChild(_),O.appendChild(C),T.appendChild(O);let z=document.createElement("div");z.className="trim-grid";let H=document.createElement("input");H.type="number",H.className="input-box",H.min="0",H.max=String(Math.max(.1,r-.1)),H.step="0.1",H.value=String(a.startSec),H.placeholder="Start (s)",H.addEventListener("input",()=>{a.startSec=Math.max(0,Number(H.value)||0),M()});let V=document.createElement("input");V.type="number",V.className="input-box",V.min="0.2",V.max=String(Math.max(1,r)),V.step="0.1",V.value=String(a.endSec),V.placeholder="End (s)",V.addEventListener("input",()=>{a.endSec=Math.max(a.startSec+.2,Number(V.value)||r),M()}),z.appendChild(H),z.appendChild(V),T.appendChild(z),h.appendChild(T);function te(u,Te,He,re){let X=document.createElement("div");X.className="section";let q=document.createElement("div");q.className="section-head";let Me=document.createElement("label");Me.textContent=u,q.appendChild(Me),X.appendChild(q);let fe=document.createElement("div");fe.className="chip-row";let Qe=[];for(let Ve of Te){let Z=document.createElement("button");Z.type="button",Z.className=`chip ${Ve.value===He?"active":""}`,Z.textContent=Ve.label,Z.addEventListener("click",()=>{for(let Ht of Qe)Ht.classList.remove("active");Z.classList.add("active"),re(Ve.value),M()}),Qe.push(Z),fe.appendChild(Z)}return X.appendChild(fe),h.appendChild(X),X}te("Speed",[{label:"0.5\xD7",value:.5},{label:"1\xD7",value:1},{label:"1.5\xD7",value:1.5},{label:"2\xD7",value:2}],a.speed,u=>{a.speed=u}),te("Playback",[{label:"Normal",value:"normal"},{label:"Reverse",value:"reverse"},{label:"Boomerang",value:"boomerang"}],a.playbackMode,u=>{a.playbackMode=u}),te("Frame rate",[8,10,12,15,20,24].map(u=>({label:`${u} fps`,value:u})),a.fps,u=>{a.fps=u}),te("Max width",[{label:"Original",value:0},{label:"720px",value:720},{label:"640px",value:640},{label:"480px",value:480},{label:"360px",value:360}],a.maxWidth,u=>{a.maxWidth=u});let Ft=te("Color palette",[{label:"High (256)",value:256},{label:"Balanced (128)",value:128},{label:"Compact (64)",value:64}],a.maxColors,u=>{a.maxColors=u}),Oe=document.createElement("div");Oe.style.marginTop="8px";let Ce=document.createElement("label");Ce.className="toggle-label";let me=document.createElement("input");me.type="checkbox",me.checked=a.dither,me.addEventListener("change",()=>{a.dither=me.checked}),Ce.appendChild(me),Ce.appendChild(document.createTextNode("Ordered dithering (smoother gradients)")),Oe.appendChild(Ce),Ft.appendChild(Oe);let ne=document.createElement("div");ne.className="custom-mb-wrap",ne.style.display="none";let $=document.createElement("input");$.type="number",$.className="input-box",$.min="0.5",$.max="500",$.step="0.5",$.value=String(a.customMb),$.style.width="110px",$.addEventListener("input",()=>{a.customMb=Math.max(.5,Number($.value)||50),M()});let Be=document.createElement("span");Be.className="hint",Be.textContent="mb maximum file size",ne.appendChild($),ne.appendChild(Be),te("File size limit",[{label:"No limit",value:"none"},{label:"< 8 mb",value:"8"},{label:"< 10 mb",value:"10"},{label:"< 25 mb",value:"25"},{label:"< 50 mb",value:"50"},{label:"Custom",value:"custom"}],a.sizeCapMode,u=>{a.sizeCapMode=u,ne.style.display=u==="custom"?"flex":"none"}).appendChild(ne);let ke=document.createElement("div");ke.className="section";let Fe=document.createElement("div");Fe.className="section-head";let Ze=document.createElement("label");Ze.textContent="Output filename",Fe.appendChild(Ze),ke.appendChild(Fe);let oe=document.createElement("input");oe.type="text",oe.className="input-box",oe.value=a.filename,oe.addEventListener("input",()=>{a.filename=oe.value.trim()||"clip.gif"}),ke.appendChild(oe),h.appendChild(ke),h.appendChild(L),M();let Se=document.createElement("div");Se.className="footer";let ue=document.createElement("button");ue.type="button",ue.className="btn-secondary",ue.textContent="Cancel",ue.addEventListener("click",()=>this.close());let ie=document.createElement("button");ie.type="button",ie.className="btn-primary",ie.textContent="Convert & save gif",ie.addEventListener("click",()=>{let u={fps:a.fps,maxWidth:a.maxWidth,maxColors:a.maxColors,dither:a.dither,startTimeSec:Math.max(0,a.startSec),endTimeSec:Math.max(a.startSec+.2,a.endSec),speed:a.speed,playbackMode:a.playbackMode,maxBytes:A(),filename:a.filename.endsWith(".gif")?a.filename:`${a.filename}.gif`};this.close(),o(u)}),Se.appendChild(ue),Se.appendChild(ie),h.appendChild(Se),m.appendChild(h),s.appendChild(m),(document.documentElement||document.body).appendChild(i),this.host=i,ie.focus(),this.onKeyDownBound=u=>{u.key==="Escape"&&this.close()},window.addEventListener("keydown",this.onKeyDownBound,!0)}close(){this.onKeyDownBound&&(window.removeEventListener("keydown",this.onKeyDownBound,!0),this.onKeyDownBound=null),this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(ut);e&&e.remove()}};var ze="extools-image-dock-host",Kt=`
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 2147483647;
    font-family: ${G};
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
`,J="http://www.w3.org/2000/svg";function Xt(){let t=document.createElementNS(J,"svg");t.setAttribute("viewBox","0 0 20 20"),t.setAttribute("fill","none");let e=document.createElementNS(J,"defs"),n=document.createElementNS(J,"linearGradient");n.setAttribute("id","cc-dock-grad"),n.setAttribute("x1","0%"),n.setAttribute("y1","0%"),n.setAttribute("x2","100%"),n.setAttribute("y2","100%");let o=document.createElementNS(J,"stop");o.setAttribute("offset","0%"),o.setAttribute("stop-color","#a3e635");let i=document.createElementNS(J,"stop");i.setAttribute("offset","100%"),i.setAttribute("stop-color","#2dd4bf"),n.appendChild(o),n.appendChild(i),e.appendChild(n),t.appendChild(e);let s=document.createElementNS(J,"rect");s.setAttribute("x","2.5"),s.setAttribute("y","3.5"),s.setAttribute("width","15"),s.setAttribute("height","13"),s.setAttribute("rx","2.5"),s.setAttribute("stroke","url(#cc-dock-grad)"),s.setAttribute("stroke-width","1.7"),t.appendChild(s);let c=document.createElementNS(J,"circle");c.setAttribute("cx","7"),c.setAttribute("cy","7.8"),c.setAttribute("r","1.3"),c.setAttribute("fill","url(#cc-dock-grad)"),t.appendChild(c);let r=document.createElementNS(J,"path");return r.setAttribute("d","M4.5 14L8.2 10.4L10.8 12.8L13.2 10.6L16 14"),r.setAttribute("stroke","url(#cc-dock-grad)"),r.setAttribute("stroke-width","1.6"),r.setAttribute("stroke-linecap","round"),r.setAttribute("stroke-linejoin","round"),t.appendChild(r),t}function ft(t){let e=atob(t),n=new Uint8Array(e.length);for(let o=0;o<e.length;o++)n[o]=e.charCodeAt(o);return new Blob([n],{type:"image/png"})}var De=class{constructor(e,n,o,i){this.onDownloadPng=e;this.onDismissShelf=n;this.onSelectItem=o;this.onClearAll=i;this.onPageHideBound=()=>this.cleanupLocalDom()}host=null;cardEl=null;blobUrls=[];currentSignature=null;activeShelfToken=null;itemCount=0;dismissing=!1;wheelResetTimer=null;closeTimer=null;onPageHideBound;dispose(){this.cleanupLocalDom()}show(e,n){let o=e.items??[];if(o.length===0){this.cleanupLocalDom();return}let i=o.find(g=>g.shelfToken===e.activeToken)??o[0],s=`${i.shelfToken}|${o.map(g=>g.shelfToken).join(",")}`;if(this.currentSignature===s&&this.host&&document.getElementById(ze)&&!this.dismissing){n&&this.tryCopyBlobToClipboard(ft(i.pngBase64));return}this.cleanupLocalDom();let c=o.map(g=>{let C=ft(g.pngBase64),_=new File([C],g.filename,{type:"image/png"}),z=URL.createObjectURL(C);return this.blobUrls.push(z),{payload:g,blob:C,file:_,blobUrl:z}}),r=Math.max(0,c.findIndex(g=>g.payload.shelfToken===i.shelfToken)),l=c[r];this.currentSignature=s,this.activeShelfToken=l.payload.shelfToken,this.itemCount=c.length,this.dismissing=!1,n&&this.tryCopyBlobToClipboard(l.blob);let a=document.createElement("div");a.id=ze;let m=a.attachShadow({mode:"closed"}),h=document.createElement("style");h.textContent=Kt,m.appendChild(h);let d=document.createElement("div");d.className="card",this.cardEl=d;let f=document.createElement("div");f.className="top-row";let x=document.createElement("div");x.className="title-wrap",x.appendChild(Xt());let S=document.createElement("span");if(S.className="title-text",S.textContent="Ready as png",x.appendChild(S),c.length>1){let g=document.createElement("span");g.className="count-pill",g.textContent=`${r+1}/${c.length}`,x.appendChild(g)}f.appendChild(x);let b=document.createElement("div");if(b.className="top-actions",c.length>1){let g=document.createElement("button");g.type="button",g.className="clear-btn",g.textContent="Clear",g.title="Dismiss all images in stack",g.addEventListener("click",()=>this.dismissAllUser()),b.appendChild(g)}let p=document.createElement("button");p.type="button",p.className="close-btn",p.textContent="\xD7",p.title=c.length>1?"Dismiss this image":"Dismiss",p.addEventListener("click",()=>this.dismissUser("right")),b.appendChild(p),f.appendChild(b),d.appendChild(f);let y=(g,C)=>{d.classList.add("dragging");let _=g.dataTransfer;if(_){_.effectAllowed="copy";try{_.items.clear(),_.items.add(C.file)}catch{}try{_.setData("DownloadURL",`image/png:${C.payload.filename}:${C.blobUrl}`)}catch{}try{_.setData("text/uri-list",C.blobUrl),_.setData("text/plain",C.payload.filename)}catch{}}},v=()=>{d.classList.remove("dragging")},k=document.createElement("div");k.className="thumb-stage",k.draggable=!0;let E=document.createElement("img");E.className="thumb-img",E.src=l.blobUrl,E.alt=l.payload.filename,E.decoding="async",E.draggable=!0,k.appendChild(E);let I=document.createElement("div");I.className="drag-hint",I.textContent="Drag out as png",k.appendChild(I),k.addEventListener("dragstart",g=>y(g,l)),k.addEventListener("dragend",v),d.appendChild(k);let N=document.createElement("div");N.className="meta-row";let P=document.createElement("div");P.className="meta-text";let L=document.createElement("div");L.className="file-name",L.textContent=l.payload.filename,L.title=l.payload.filename;let w=document.createElement("div");w.className="file-stats",w.textContent=`${l.payload.width}\xD7${l.payload.height} \xB7 ${Q(l.payload.bytes)}`,P.appendChild(L),P.appendChild(w),N.appendChild(P);let D=document.createElement("div");D.className="btn-group";let A=document.createElement("button");A.type="button",A.className="mini-btn",A.textContent="Copy",A.addEventListener("click",()=>{this.tryCopyBlobToClipboard(l.blob).then(g=>{A.textContent=g?"Copied":"Copy",window.setTimeout(()=>{A.textContent="Copy"},1400)})});let M=document.createElement("button");M.type="button",M.className="mini-btn",M.textContent="Save",M.addEventListener("click",()=>{this.onDownloadPng(l.payload.shelfToken)}),D.appendChild(A),D.appendChild(M),N.appendChild(D),d.appendChild(N);let T=null;if(c.length>1){T=document.createElement("div"),T.className="stack-strip";for(let g of c){let C=document.createElement("button");C.type="button",C.className=`stack-item ${g.payload.shelfToken===l.payload.shelfToken?"active":""}`,C.title=`${g.payload.filename} \xB7 click to preview or drag out`,C.draggable=!0;let _=document.createElement("img");_.src=g.blobUrl,_.alt=g.payload.filename,_.draggable=!0,C.appendChild(_),C.addEventListener("click",()=>{g.payload.shelfToken!==this.activeShelfToken&&this.onSelectItem(g.payload.shelfToken)}),C.addEventListener("dragstart",z=>{z.stopPropagation(),y(z,g)}),C.addEventListener("dragend",v),T.appendChild(C)}d.appendChild(T)}let O=document.createElement("div");O.className="accent-line",d.appendChild(O),this.attachSwipeToDismiss(d,k,T),m.appendChild(d),(document.documentElement||document.body).appendChild(a),this.host=a,window.addEventListener("pagehide",this.onPageHideBound,{once:!0})}attachSwipeToDismiss(e,n,o){let i=null,s=0,c=0,r=0,l=0,a=0;e.addEventListener("pointerdown",d=>{if(d.button!==0||this.dismissing)return;let f=d.target;f&&(n.contains(f)||o&&o.contains(f)||f instanceof Element&&f.closest("button")||(i=d.pointerId,s=d.clientX,c=d.clientY,r=performance.now(),l=0,a=0,e.setPointerCapture(i),e.classList.add("swiping")))}),e.addEventListener("pointermove",d=>{if(i===null||d.pointerId!==i||this.dismissing)return;let f=d.clientX-s,x=d.clientY-c;l=f,a=x;let S=f>=0?f:f*.2,b=x<=0?x:x*.2,p=Math.min(1,Math.max(S/120,-b/90));e.style.transform=`translate3d(${S}px, ${b}px, 0)`,e.style.opacity=String(Math.max(.25,1-p*.65))});let m=d=>{if(i===null||d.pointerId!==i)return;try{e.releasePointerCapture(i)}catch{}i=null,e.classList.remove("swiping");let f=Math.max(16,performance.now()-r),x=l/f,S=a/f;l>60||l>24&&x>.42?this.dismissUser("right"):a<-50||a<-20&&S<-.42?this.dismissUser("up"):(e.style.transform="",e.style.opacity="")};e.addEventListener("pointerup",m),e.addEventListener("pointercancel",m);let h=0;e.addEventListener("wheel",d=>{if(this.dismissing||Math.abs(d.deltaX)<=Math.abs(d.deltaY)||Math.abs(d.deltaX)<2)return;d.preventDefault(),h+=Math.abs(d.deltaX);let f=Math.min(140,h*.9);if(e.style.transform=`translate3d(${f}px, 0, 0)`,e.style.opacity=String(Math.max(.25,1-f/130*.65)),this.wheelResetTimer!==null&&window.clearTimeout(this.wheelResetTimer),h>=72){h=0,this.dismissUser("right");return}this.wheelResetTimer=window.setTimeout(()=>{h=0,this.dismissing||(e.style.transform="",e.style.opacity="")},160)},{passive:!1})}hideFromRemote(e){e&&this.activeShelfToken&&e!==this.activeShelfToken||this.animateAndCleanup("right",!1)}dismissUser(e){if(this.dismissing)return;let n=this.activeShelfToken;if(this.itemCount>1&&n){this.onDismissShelf(n);return}this.animateAndCleanup(e,!0)}dismissAllUser(){if(this.dismissing)return;this.dismissing=!0,this.onClearAll();let e=this.cardEl;e?(e.style.transform="",e.style.opacity="",e.classList.add("closing"),this.closeTimer=window.setTimeout(()=>this.cleanupLocalDom(),210)):this.cleanupLocalDom()}animateAndCleanup(e,n){if(this.dismissing)return;this.dismissing=!0;let o=this.activeShelfToken;n&&o&&this.onDismissShelf(o);let i=this.cardEl;i?(i.style.transform="",i.style.opacity="",i.classList.add(e==="up"?"closing-up":"closing"),this.closeTimer=window.setTimeout(()=>{this.cleanupLocalDom()},210)):this.cleanupLocalDom()}cleanupLocalDom(){window.removeEventListener("pagehide",this.onPageHideBound),this.closeTimer!==null&&(window.clearTimeout(this.closeTimer),this.closeTimer=null),this.wheelResetTimer!==null&&(window.clearTimeout(this.wheelResetTimer),this.wheelResetTimer=null);for(let n of this.blobUrls)try{URL.revokeObjectURL(n)}catch{}this.blobUrls=[],this.currentSignature=null,this.activeShelfToken=null,this.itemCount=0,this.cardEl=null,this.dismissing=!1,this.host&&(this.host.remove(),this.host=null);let e=document.getElementById(ze);e&&e.remove()}async tryCopyBlobToClipboard(e){try{if(typeof navigator<"u"&&navigator.clipboard&&typeof ClipboardItem<"u")return await navigator.clipboard.write([new ClipboardItem({"image/png":e})]),!0}catch{}return!1}};var gt="extools-quick-video-prompt-host",U="http://www.w3.org/2000/svg",Jt=`
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: ${G};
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
    position: fixed;
    width: 288px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 14px;
    overflow: hidden;
    animation: extools-qv-in 0.16s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.14s ease, transform 0.14s ease;
  }

  .card.closing {
    opacity: 0;
    transform: translateY(4px) scale(0.97);
    pointer-events: none;
  }

  @keyframes extools-qv-in {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 10px 8px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .title-wrap {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .title-wrap svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    display: block;
  }

  .title-text {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #ffffff;
    white-space: nowrap;
  }

  .meta-pill {
    font-size: 10.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(45, 212, 191, 0.1);
    border: 1px solid rgba(45, 212, 191, 0.25);
    color: #2dd4bf;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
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
    flex-shrink: 0;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(163, 230, 53, 0.4);
    color: #ffffff;
  }

  .actions {
    padding: 7px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .option-btn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.09);
    background: rgba(255, 255, 255, 0.04);
    color: #ffffff;
    text-align: left;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
  }

  .option-btn:hover,
  .option-btn:focus-visible {
    outline: none;
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(45, 212, 191, 0.5);
  }

  .option-btn:active {
    transform: scale(0.985);
  }

  .option-icon {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .option-icon svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  .option-text {
    min-width: 0;
    flex: 1;
  }

  .option-title {
    font-size: 12.5px;
    font-weight: 600;
    color: #ffffff;
    line-height: 1.25;
  }

  .option-sub {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.58);
    line-height: 1.25;
  }

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`;function ht(t){let e=document.createElementNS(U,"svg");e.setAttribute("viewBox","0 0 20 20"),e.setAttribute("fill","none");let n=document.createElementNS(U,"defs"),o=document.createElementNS(U,"linearGradient"),i=`extools-qv-grad-${t}`;o.setAttribute("id",i),o.setAttribute("x1","0%"),o.setAttribute("y1","0%"),o.setAttribute("x2","100%"),o.setAttribute("y2","100%");let s=document.createElementNS(U,"stop");s.setAttribute("offset","0%"),s.setAttribute("stop-color","#a3e635");let c=document.createElementNS(U,"stop");if(c.setAttribute("offset","100%"),c.setAttribute("stop-color",t==="compress"?"#a855f7":"#2dd4bf"),o.appendChild(s),o.appendChild(c),n.appendChild(o),e.appendChild(n),t==="play"){let r=document.createElementNS(U,"path");r.setAttribute("d","M6.2 4.6L15.4 10L6.2 15.4V4.6Z"),r.setAttribute("fill",`url(#${i})`),e.appendChild(r)}else if(t==="download"){let r=document.createElementNS(U,"path");r.setAttribute("d","M10 3.5V12.2M10 12.2L6.6 8.8M10 12.2L13.4 8.8"),r.setAttribute("stroke",`url(#${i})`),r.setAttribute("stroke-width","1.8"),r.setAttribute("stroke-linecap","round"),r.setAttribute("stroke-linejoin","round"),e.appendChild(r);let l=document.createElementNS(U,"path");l.setAttribute("d","M4 13.8V15.2C4 16 4.6 16.5 5.4 16.5H14.6C15.4 16.5 16 16 16 15.2V13.8"),l.setAttribute("stroke",`url(#${i})`),l.setAttribute("stroke-width","1.8"),l.setAttribute("stroke-linecap","round"),e.appendChild(l)}else{let r=document.createElementNS(U,"path");r.setAttribute("d","M4.5 5.5L8.5 9.5M8.5 9.5H5.5M8.5 9.5V6.5"),r.setAttribute("stroke",`url(#${i})`),r.setAttribute("stroke-width","1.7"),r.setAttribute("stroke-linecap","round"),r.setAttribute("stroke-linejoin","round"),e.appendChild(r);let l=document.createElementNS(U,"path");l.setAttribute("d","M15.5 14.5L11.5 10.5M11.5 10.5H14.5M11.5 10.5V13.5"),l.setAttribute("stroke",`url(#${i})`),l.setAttribute("stroke-width","1.7"),l.setAttribute("stroke-linecap","round"),l.setAttribute("stroke-linejoin","round"),e.appendChild(l)}return e}var Ie=class{host=null;cardEl=null;closeTimer=null;onOutsidePointerBound=null;onKeyDownBound=null;onDismissEventBound=null;open(e,n,o,i){this.removeImmediate();let s=Math.max(1,Math.min(500,Math.round(o.sizeCapMb||50))),c=document.createElement("div");c.id=gt;let r=c.attachShadow({mode:"closed"}),l=document.createElement("style");l.textContent=Jt,r.appendChild(l);let a=document.createElement("div");a.className="card",a.setAttribute("role","dialog"),a.setAttribute("aria-label","Download video as gif");let m=288,h=178,d=12,f=Math.max(d,Math.min(window.innerWidth-m-d,e+6)),x=Math.max(d,Math.min(window.innerHeight-h-d,n+6));a.style.left=`${Math.round(f)}px`,a.style.top=`${Math.round(x)}px`;let S=document.createElement("div");S.className="header";let b=document.createElement("div");b.className="title-wrap",b.appendChild(ht("play"));let p=document.createElement("span");if(p.className="title-text",p.textContent="Video to gif",b.appendChild(p),o.width>0&&o.height>0){let w=document.createElement("span");w.className="meta-pill";let D=o.duration>0?` \xB7 ${o.duration.toFixed(1)}s`:"";w.textContent=`${o.width}\xD7${o.height}${D}`,b.appendChild(w)}let y=document.createElement("button");y.type="button",y.className="close-btn",y.title="Close",y.setAttribute("aria-label","Close"),y.textContent="\xD7",y.addEventListener("click",()=>this.close()),S.appendChild(b),S.appendChild(y),a.appendChild(S);let v=document.createElement("div");v.className="actions";let k=w=>{this.removeImmediate(),i(w)},E=(w,D,A,M)=>{let T=document.createElement("button");T.type="button",T.className="option-btn",T.dataset.mode=w;let O=document.createElement("div");O.className="option-icon",O.appendChild(ht(D));let g=document.createElement("div");g.className="option-text";let C=document.createElement("div");C.className="option-title",C.textContent=A;let _=document.createElement("div");return _.className="option-sub",_.textContent=M,g.appendChild(C),g.appendChild(_),T.appendChild(O),T.appendChild(g),T.addEventListener("click",()=>k(w)),T},I=E("standard","download","Download as gif","Instant conversion with your default settings"),N=E("capped","compress",`Download as gif (compressed to ${s}mb)`,`Auto-optimizes size to stay under ${s}mb`);v.appendChild(I),v.appendChild(N),a.appendChild(v);let P=document.createElement("div");P.className="accent-line",a.appendChild(P),r.appendChild(a),(document.documentElement||document.body).appendChild(c),this.host=c,this.cardEl=a;let L=a.getBoundingClientRect();L.bottom>window.innerHeight-d&&(a.style.top=`${Math.max(d,Math.round(window.innerHeight-L.height-d))}px`),L.right>window.innerWidth-d&&(a.style.left=`${Math.max(d,Math.round(window.innerWidth-L.width-d))}px`),this.onOutsidePointerBound=w=>{(typeof w.composedPath=="function"?w.composedPath():[]).includes(c)||this.close()},this.onKeyDownBound=w=>{w.key==="Escape"?(w.preventDefault(),this.close()):w.key==="1"?(w.preventDefault(),k("standard")):w.key==="2"&&(w.preventDefault(),k("capped"))},this.onDismissEventBound=()=>this.close(),window.addEventListener("pointerdown",this.onOutsidePointerBound,!0),window.addEventListener("keydown",this.onKeyDownBound,!0),window.addEventListener("blur",this.onDismissEventBound),window.addEventListener("resize",this.onDismissEventBound,{passive:!0}),window.addEventListener("scroll",this.onDismissEventBound,{capture:!0,passive:!0})}close(){if(this.detachListeners(),!this.host)return;this.closeTimer!==null&&(window.clearTimeout(this.closeTimer),this.closeTimer=null);let e=this.cardEl;e?(e.classList.add("closing"),this.closeTimer=window.setTimeout(()=>this.removeImmediate(),150)):this.removeImmediate()}dispose(){this.removeImmediate()}detachListeners(){this.onOutsidePointerBound&&(window.removeEventListener("pointerdown",this.onOutsidePointerBound,!0),this.onOutsidePointerBound=null),this.onKeyDownBound&&(window.removeEventListener("keydown",this.onKeyDownBound,!0),this.onKeyDownBound=null),this.onDismissEventBound&&(window.removeEventListener("blur",this.onDismissEventBound),window.removeEventListener("resize",this.onDismissEventBound),window.removeEventListener("scroll",this.onDismissEventBound,!0),this.onDismissEventBound=null)}removeImmediate(){this.detachListeners(),this.closeTimer!==null&&(window.clearTimeout(this.closeTimer),this.closeTimer=null),this.host&&(this.host.remove(),this.host=null),this.cardEl=null;let e=document.getElementById(gt);e&&e.remove()}};var ge="extools-toast-host",qt=`
  :host {
    all: initial;
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 2147483647;
    font-family: ${G};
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
`,W="http://www.w3.org/2000/svg";function Zt(t){let e=document.createElementNS(W,"svg");e.setAttribute("viewBox","0 0 20 20"),e.setAttribute("fill","none");let n=document.createElementNS(W,"defs"),o=document.createElementNS(W,"linearGradient"),i=`cc-tg-${t}`;o.setAttribute("id",i),o.setAttribute("x1","0%"),o.setAttribute("y1","0%"),o.setAttribute("x2","100%"),o.setAttribute("y2","100%");let s=document.createElementNS(W,"stop");s.setAttribute("offset","0%"),s.setAttribute("stop-color",t==="error"?"#f87171":"#a3e635");let c=document.createElementNS(W,"stop");if(c.setAttribute("offset","100%"),c.setAttribute("stop-color",t==="error"?"#fb7185":"#2dd4bf"),o.appendChild(s),o.appendChild(c),n.appendChild(o),e.appendChild(n),t==="spinner"){e.setAttribute("class","spinner-svg");let r=document.createElementNS(W,"circle");r.setAttribute("cx","10"),r.setAttribute("cy","10"),r.setAttribute("r","7"),r.setAttribute("stroke","rgba(255,255,255,0.16)"),r.setAttribute("stroke-width","2"),e.appendChild(r);let l=document.createElementNS(W,"path");l.setAttribute("d","M10 3a7 7 0 0 1 7 7"),l.setAttribute("stroke",`url(#${i})`),l.setAttribute("stroke-width","2.2"),l.setAttribute("stroke-linecap","round"),e.appendChild(l)}else if(t==="done"){let r=document.createElementNS(W,"path");r.setAttribute("class","check-path"),r.setAttribute("d","M4.5 10.5L8.2 14.2L15.5 6.5"),r.setAttribute("stroke",`url(#${i})`),r.setAttribute("stroke-width","2.2"),r.setAttribute("stroke-linecap","round"),r.setAttribute("stroke-linejoin","round"),e.appendChild(r)}else if(t==="error"){let r=document.createElementNS(W,"path");r.setAttribute("d","M10 5.5v5.5M10 14.2v.4"),r.setAttribute("stroke",`url(#${i})`),r.setAttribute("stroke-width","2.2"),r.setAttribute("stroke-linecap","round"),e.appendChild(r)}else{let r=document.createElementNS(W,"path");r.setAttribute("d","M6.5 6.5l7 7M13.5 6.5l-7 7"),r.setAttribute("stroke","rgba(255,255,255,0.65)"),r.setAttribute("stroke-width","2"),r.setAttribute("stroke-linecap","round"),e.appendChild(r)}return e}var Ne=class{constructor(e){this.onCancelJob=e}shadowRoot=null;stackEl=null;toastEls=new Map;dismissTimers=new Map;removeTimers=new Map;ensureHost(){if(this.stackEl&&document.getElementById(ge))return this.stackEl;let e=document.getElementById(ge);e&&e.remove();let n=document.createElement("div");n.id=ge;let o=n.attachShadow({mode:"closed"}),i=document.createElement("style");i.textContent=qt,o.appendChild(i);let s=document.createElement("div");return s.className="stack",o.appendChild(s),(document.documentElement||document.body).appendChild(n),this.shadowRoot=o,this.stackEl=s,s}update(e){let n=this.ensureHost(),o=this.toastEls.get(e.jobId);o||(o=document.createElement("div"),o.className="toast",o.dataset.jobId=e.jobId,n.appendChild(o),this.toastEls.set(e.jobId,o));let i=this.dismissTimers.get(e.jobId);i!==void 0&&(window.clearTimeout(i),this.dismissTimers.delete(e.jobId));let s=e.phase==="done",c=e.phase==="error",r=e.phase==="cancelled",l=s||c||r;o.classList.remove("closing"),o.textContent="";let a=document.createElement("div");a.className="header";let m=document.createElement("div");if(m.className="icon-wrap",e.accentColor&&/^#[0-9a-f]{6}$/i.test(e.accentColor)){let p=document.createElement("div");p.style.width="14px",p.style.height="14px",p.style.borderRadius="4px",p.style.background=e.accentColor,p.style.border="1px solid rgba(255,255,255,0.35)",m.appendChild(p)}else m.appendChild(Zt(s?"done":c?"error":r?"cancelled":"spinner"));a.appendChild(m);let h=document.createElement("div");h.className="title-wrap";let d=document.createElement("div");d.className="brand",d.textContent=`exTools \xB7 ${e.category||"gif"}`,h.appendChild(d);let f=document.createElement("div");f.className="label",f.textContent=e.label,f.title=e.label,h.appendChild(f),a.appendChild(h);let x=document.createElement("button");x.type="button",x.className="action-btn",l?(x.textContent="Close",x.addEventListener("click",()=>this.dismiss(e.jobId))):(x.textContent="Cancel",x.addEventListener("click",()=>this.onCancelJob(e.jobId))),a.appendChild(x),o.appendChild(a);let S=e.error||e.detail;if(S){let p=document.createElement("div");p.className=`detail ${c?"error-text":""}`,p.textContent=S,o.appendChild(p)}let b=s&&e.category&&(e.category==="link"||e.category==="color"||e.category==="frame");if(!c&&!r&&!b){let p=document.createElement("div");p.className="progress-row";let y=document.createElement("div");y.className="track";let v=document.createElement("div");v.className=`fill ${s?"done":""}`;let k=Math.max(0,Math.min(100,Math.round(e.percent)));v.style.width=`${k}%`,y.appendChild(v);let E=document.createElement("div");E.className="pct",E.textContent=`${k}%`,p.appendChild(y),p.appendChild(E),o.appendChild(p)}if(l){let p=c?8500:s?5e3:2200,y=window.setTimeout(()=>this.dismiss(e.jobId),p);this.dismissTimers.set(e.jobId,y)}}dismiss(e){let n=this.dismissTimers.get(e);n!==void 0&&(window.clearTimeout(n),this.dismissTimers.delete(e));let o=this.removeTimers.get(e);o!==void 0&&(window.clearTimeout(o),this.removeTimers.delete(e));let i=this.toastEls.get(e);if(i){i.classList.add("closing");let s=window.setTimeout(()=>{if(this.removeTimers.delete(e),i.remove(),this.toastEls.delete(e),this.toastEls.size===0&&this.shadowRoot){let c=document.getElementById(ge);c&&c.remove(),this.shadowRoot=null,this.stackEl=null}},190);this.removeTimers.set(e,s)}}dismissAll(){for(let n of this.dismissTimers.values())window.clearTimeout(n);this.dismissTimers.clear();for(let n of this.removeTimers.values())window.clearTimeout(n);this.removeTimers.clear(),this.toastEls.clear();let e=document.getElementById(ge);e&&e.remove(),this.shadowRoot=null,this.stackEl=null}};var $e="extools-video-drop-host",tn=/\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi)$/i,nn=/\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i,on=`
  :host {
    all: initial;
    position: fixed;
    left: 50%;
    bottom: 26px;
    transform: translateX(-50%);
    z-index: 2147483647;
    font-family: ${G};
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
`,Y="http://www.w3.org/2000/svg";function rn(t){let e=document.createElementNS(Y,"svg");e.setAttribute("viewBox","0 0 20 20"),e.setAttribute("fill","none");let n=document.createElementNS(Y,"defs"),o=document.createElementNS(Y,"linearGradient"),i=`cc-drop-grad-${t}`;o.setAttribute("id",i),o.setAttribute("x1","0%"),o.setAttribute("y1","0%"),o.setAttribute("x2","100%"),o.setAttribute("y2","100%");let s=document.createElementNS(Y,"stop");s.setAttribute("offset","0%"),s.setAttribute("stop-color","#a3e635");let c=document.createElementNS(Y,"stop");if(c.setAttribute("offset","100%"),c.setAttribute("stop-color",t==="compress"?"#a855f7":"#2dd4bf"),o.appendChild(s),o.appendChild(c),n.appendChild(o),e.appendChild(n),t==="compress"){let r=document.createElementNS(Y,"path");r.setAttribute("d","M4.5 5.5L8.5 9.5M8.5 9.5H5.5M8.5 9.5V6.5"),r.setAttribute("stroke",`url(#${i})`),r.setAttribute("stroke-width","1.7"),r.setAttribute("stroke-linecap","round"),r.setAttribute("stroke-linejoin","round"),e.appendChild(r);let l=document.createElementNS(Y,"path");l.setAttribute("d","M15.5 14.5L11.5 10.5M11.5 10.5H14.5M11.5 10.5V13.5"),l.setAttribute("stroke",`url(#${i})`),l.setAttribute("stroke-width","1.7"),l.setAttribute("stroke-linecap","round"),l.setAttribute("stroke-linejoin","round"),e.appendChild(l)}else{let r=document.createElementNS(Y,"path");r.setAttribute("d","M10 3.5V12.2M10 12.2L6.6 8.8M10 12.2L13.4 8.8"),r.setAttribute("stroke",`url(#${i})`),r.setAttribute("stroke-width","1.8"),r.setAttribute("stroke-linecap","round"),r.setAttribute("stroke-linejoin","round"),e.appendChild(r);let l=document.createElementNS(Y,"path");l.setAttribute("d","M4 13.8V15.2C4 16 4.6 16.5 5.4 16.5H14.6C15.4 16.5 16 16 16 15.2V13.8"),l.setAttribute("stroke",`url(#${i})`),l.setAttribute("stroke-width","1.8"),l.setAttribute("stroke-linecap","round"),e.appendChild(l)}return e}function Ue(t,e=!1){if(e)return null;let n=t.dataTransfer;if(!n||!(n.types&&Array.from(n.types).includes("Files")))return null;let i=n.items;if(i&&i.length>0){let s=!1,c=!1,r=!1,l=!1;for(let a=0;a<i.length;a++){let m=i[a];m.kind==="file"&&(s=!0,m.type.startsWith("video/")?c=!0:m.type.startsWith("image/")?r=!0:m.type||(l=!0))}if(s)return c&&!r?"video":r&&!c?"image":c||r||l?"unknown":null}return"unknown"}function an(t){let e=t.dataTransfer?.files;if(!e||e.length===0)return null;for(let n=0;n<e.length;n++){let o=e[n];if(o.size>0&&o.size<=314572800&&(o.type.startsWith("video/")||tn.test(o.name)))return o}return null}function sn(t){let e=t.dataTransfer?.files;if(!e||e.length===0)return null;for(let n=0;n<e.length;n++){let o=e[n];if(o.size>0&&o.size<=52428800&&(o.type.startsWith("image/")||nn.test(o.name)))return o}return null}var Le=class{constructor(e,n,o){this.onVideoDropped=e;this.onImageDropped=n;this.onUnsupportedFile=o}host=null;trayEl=null;activeKind=null;imageCompressCapMb=10;watchdogTimer=null;hideAnimTimer=null;closing=!1;setImageCompressCapMb(e){Number.isFinite(e)&&e>=1&&e<=50&&(this.imageCompressCapMb=Math.round(e))}show(e="video"){if(this.resetWatchdog(),this.host&&document.getElementById($e)&&!this.closing&&this.activeKind===e)return;this.removeImmediate();let n=document.createElement("div");n.id=$e;let o=n.attachShadow({mode:"closed"}),i=document.createElement("style");i.textContent=on,o.appendChild(i);let s=document.createElement("div");s.className="tray";let c=l=>{let a=document.createElement("div");a.className=`zone${l.single?" single":""}${l.compressStyle?" compress":""}`;let m=document.createElement("div");m.className="inner";let h=document.createElement("div");h.className="icon-box",h.appendChild(rn(l.icon)),m.appendChild(h);let d=document.createElement("div");d.className="text-col";let f=document.createElement("div");f.className="title",f.textContent=l.idleTitle;let x=document.createElement("div");x.className="subtitle",x.textContent=l.subtitle,d.appendChild(f),d.appendChild(x),m.appendChild(d),a.appendChild(m);let S=document.createElement("div");S.className="accent-line",a.appendChild(S);let b=0;return a.addEventListener("dragenter",p=>{p.preventDefault(),p.stopPropagation(),b++,a.classList.add("over"),f.textContent=l.hoverTitle,this.resetWatchdog()}),a.addEventListener("dragover",p=>{p.preventDefault(),p.stopPropagation(),p.dataTransfer&&(p.dataTransfer.dropEffect="copy"),a.classList.add("over"),this.resetWatchdog()}),a.addEventListener("dragleave",p=>{p.stopPropagation(),b=Math.max(0,b-1),b===0&&(a.classList.remove("over"),f.textContent=l.idleTitle)}),a.addEventListener("drop",p=>{p.preventDefault(),p.stopPropagation(),b=0;let y=an(p),v=y?null:sn(p),k=p.dataTransfer?.files?.[0];this.hide(),y?this.onVideoDropped(y):v?this.onImageDropped(v,l.imageMode):k&&this.onUnsupportedFile&&this.onUnsupportedFile(k.name||"file")}),a},r=this.imageCompressCapMb;e==="video"?s.appendChild(c({icon:"arrow",idleTitle:"Drop video to convert to gif",hoverTitle:"Release to convert to gif",subtitle:"mp4, mov, webm \xB7 original size \xB7 under 50mb",single:!0,imageMode:"png"})):e==="image"?(s.appendChild(c({icon:"arrow",idleTitle:"Convert to png",hoverTitle:"Release for lossless png",subtitle:"Save png & add to top-right dock",imageMode:"png"})),s.appendChild(c({icon:"compress",idleTitle:`Compress under ${r}mb`,hoverTitle:`Release to fit under ${r}mb`,subtitle:"Auto-shrink & download locally",compressStyle:!0,imageMode:"compress"}))):(s.appendChild(c({icon:"arrow",idleTitle:"Drop video or image",hoverTitle:"Release to convert",subtitle:"Video \u2192 gif (<50mb) \xB7 Image \u2192 png",imageMode:"png"})),s.appendChild(c({icon:"compress",idleTitle:`Compress image (<${r}mb)`,hoverTitle:`Release to fit under ${r}mb`,subtitle:"Auto-shrink large images locally",compressStyle:!0,imageMode:"compress"}))),o.appendChild(s),(document.documentElement||document.body).appendChild(n),this.host=n,this.trayEl=s,this.activeKind=e,this.closing=!1}hide(){if(this.clearWatchdog(),!this.host||this.closing)return;this.closing=!0;let e=this.trayEl;e?(e.classList.add("closing"),this.hideAnimTimer=window.setTimeout(()=>this.removeImmediate(),190)):this.removeImmediate()}resetWatchdog(){this.clearWatchdog(),this.watchdogTimer=window.setTimeout(()=>{this.hide()},450)}clearWatchdog(){this.watchdogTimer!==null&&(window.clearTimeout(this.watchdogTimer),this.watchdogTimer=null)}removeImmediate(){this.clearWatchdog(),this.hideAnimTimer!==null&&(window.clearTimeout(this.hideAnimTimer),this.hideAnimTimer=null),this.closing=!1,this.trayEl=null,this.activeKind=null,this.host&&(this.host.remove(),this.host=null);let e=document.getElementById($e);e&&e.remove()}};var he=new Map;function Ye(t,e,n){if(n instanceof HTMLVideoElement)return{video:n,isOverlayHit:!1};if(n instanceof Element){let r=n.closest("video");if(r instanceof HTMLVideoElement)return{video:r,isOverlayHit:!1}}let o=document.elementsFromPoint(t,e);for(let r of o)if(r instanceof HTMLVideoElement)return{video:r,isOverlayHit:!0};let i=Array.from(document.querySelectorAll("video")),s=null,c=1/0;for(let r of i){let l=r.getBoundingClientRect();if(!(l.width<20||l.height<20)&&t>=l.left&&t<=l.right&&e>=l.top&&e<=l.bottom){let a=l.width*l.height;a<c&&(c=a,s=r)}}return{video:s,isOverlayHit:s!==null}}function We(t){if(!(t instanceof HTMLImageElement)||!(t.currentSrc||t.src))return!1;let n=t.getBoundingClientRect();return n.width>=16&&n.height>=16}function Ke(t,e,n){if(We(n))return n;if(n instanceof Element){let i=n.closest("picture")?.querySelector("img")??null;if(We(i))return i}let o=document.elementsFromPoint(t,e);for(let i of o)if(We(i))return i;return null}function Xe(t,e){if(t){if(t.currentSrc)return t.currentSrc;if(t.src)return t.src;let n=t.querySelector("source[src]");if(n){let o=n.getAttribute("src");if(o)try{return new URL(o,document.baseURI).href}catch{return o}}}return e}function cn(t){if(!(t.readyState<2||t.videoWidth===0||t.videoHeight===0))try{let n=Math.min(1,320/t.videoWidth),o=Math.max(2,Math.round(t.videoWidth*n)),i=Math.max(2,Math.round(t.videoHeight*n)),s=document.createElement("canvas");s.width=o,s.height=i;let c=s.getContext("2d");return c?(c.drawImage(t,0,0,o,i),s.toDataURL("image/jpeg",.78)):void 0}catch{return}}function bt(t,e){let n=Xe(t,e),o=window.location.href;if(!t)return{found:!!n,srcUrl:n,pageUrl:o,duration:0,width:640,height:360,currentTime:0,isBlob:!!n?.startsWith("blob:"),suggestedFilename:Ge(n,o)};let i=Number.isFinite(t.duration)&&t.duration>0?t.duration:0;return{found:!0,srcUrl:n,pageUrl:o,duration:i,width:t.videoWidth||Math.round(t.clientWidth)||640,height:t.videoHeight||Math.round(t.clientHeight)||360,currentTime:Number.isFinite(t.currentTime)?t.currentTime:0,isBlob:!!n?.startsWith("blob:"),posterUrl:t.poster||void 0,suggestedFilename:Ge(n,o),previewDataUrl:cn(t)}}async function xt(t,e){let n=Xe(t,e),o=window.location.href,i=t&&Number.isFinite(t.currentTime)?Math.max(0,t.currentTime):0,s=se(n,o).replace(/\.png$/i,`_frame_${Math.round(i*10)}ds.png`);if(!t||t.readyState<2||t.videoWidth===0||t.videoHeight===0)return{ok:!1,srcUrl:n,currentTime:i,suggestedFilename:s,tainted:!!n,error:"Video frame is not ready yet."};try{let r=t.videoWidth,l=t.videoHeight,a=Math.min(1,4096/Math.max(r,l)),m=Math.max(1,Math.round(r*a)),h=Math.max(1,Math.round(l*a)),d=document.createElement("canvas");d.width=m,d.height=h;let f=d.getContext("2d");if(!f)return{ok:!1,srcUrl:n,currentTime:i,suggestedFilename:s,error:"Canvas unavailable"};f.drawImage(t,0,0,m,h);let x=await new Promise(b=>d.toBlob(p=>b(p),"image/png"));return d.width=0,d.height=0,x?{ok:!0,pngBase64:await je(x),width:m,height:h,srcUrl:n,currentTime:i,suggestedFilename:s}:{ok:!1,srcUrl:n,currentTime:i,suggestedFilename:s,tainted:!0,error:"Could not read frame pixels."}}catch{return{ok:!1,srcUrl:n,currentTime:i,suggestedFilename:s,tainted:!0,error:"Video canvas is cross-origin protected."}}}function je(t){return new Promise((e,n)=>{let o=new FileReader;o.onloadend=()=>{let i=typeof o.result=="string"?o.result:"",s=i.indexOf(",");e(s>=0?i.slice(s+1):i)},o.onerror=()=>n(new Error("Failed to read captured video bytes")),o.readAsDataURL(t)})}function dn(){let t=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"];for(let e of t)if(typeof MediaRecorder<"u"&&MediaRecorder.isTypeSupported(e))return e;return""}function yt(t){let e=he.get(t);e&&(e(),he.delete(t))}async function vt(t,e,n,o){let i=Xe(e,o);if(!!i&&(i.startsWith("blob:")||nt(i,window.location.href))&&i)try{let v=await fetch(i,{credentials:i.startsWith("blob:")?"omit":"same-origin"}),k=v.headers.get("content-type");if(v.ok&&ot(k)){let E=await v.blob(),I=Math.floor(73400320*3/4);if(E.size>0&&E.size<=I){let N=await je(E);return{ok:!0,mimeType:E.type||"video/mp4",base64Data:N}}}}catch{}if(!e)return{ok:!1,error:"Could not locate the video element on this page."};let c=e.captureStream||e.mozCaptureStream;if(typeof c!="function"||typeof MediaRecorder>"u")return{ok:!1,error:"This browser or video stream does not allow in-page stream capture."};let r=e.currentTime,l=e.paused,a=e.muted,m=e.loop,h=Number.isFinite(e.duration)&&e.duration>0?e.duration:10,d=Math.max(0,Math.min(h-.1,n.startTimeSec||0)),f=n.endTimeSec&&n.endTimeSec>d?Math.min(h,n.endTimeSec):Math.min(h,d+30),x=Math.max(300,Math.round((f-d)*1e3)),S=!1,b=null,p=null,y=()=>{p!==null&&(window.clearTimeout(p),p=null),e.loop=m,e.muted=a;try{e.currentTime=r}catch{}l?e.pause():e.play().catch(()=>{})};try{e.loop=!1,e.muted=!0,e.currentTime=d,await new Promise(A=>{let M=!1,T=()=>{M||(M=!0,window.clearTimeout(O),e.removeEventListener("seeked",T),A())},O=window.setTimeout(T,800);e.addEventListener("seeked",T,{once:!0})});let v=c.call(e),k=v.getVideoTracks(),E=()=>{for(let A of v.getTracks())try{A.stop()}catch{}};if(k.length===0)return E(),y(),{ok:!1,error:"Video stream has no capturable video track (possibly protected)."};let I=new MediaStream(k),N=dn();b=N?new MediaRecorder(I,{mimeType:N,videoBitsPerSecond:4e6}):new MediaRecorder(I);let P=[];b.ondataavailable=A=>{A.data&&A.data.size>0&&P.push(A.data)};let L=new Promise((A,M)=>{if(!b){M(new Error("Recorder unavailable"));return}b.onstop=()=>{if(S){M(new Error("Capture cancelled"));return}A(new Blob(P,{type:N||"video/webm"}))},b.onerror=()=>M(new Error("MediaRecorder failed while capturing video"))});he.set(t,()=>{S=!0,b&&b.state!=="inactive"&&b.stop(),E(),y()}),b.start(250),await e.play(),await new Promise(A=>{let M=!1,T=()=>{M||(M=!0,p!==null&&(window.clearTimeout(p),p=null),e.removeEventListener("ended",T),b&&b.state!=="inactive"&&b.stop(),A())};e.addEventListener("ended",T,{once:!0}),p=window.setTimeout(T,x+120)});let w=await L;if(he.delete(t),E(),y(),w.size===0)return{ok:!1,error:"Captured video stream was empty (possibly protected)."};let D=await je(w);return{ok:!0,mimeType:w.type||"video/webm",base64Data:D}}catch(v){return he.delete(t),y(),{ok:!1,error:v instanceof Error?v.message:"Unable to capture video from this page (may be protected)."}}}var xe=null,Et=null,R=!1,de=!0,ye=!0,qe=50,Re=!1,Pe=null;function Je(){let t=xe?.deref()??null;return t&&!t.isConnected?(xe=null,null):t}var wt=3*1024*1024;function pe(){if(R)return!1;try{return!!(typeof chrome<"u"&&chrome.runtime&&chrome.runtime.id)}catch{return!1}}function ee(){R||(R=!0,xe=null,document.removeEventListener("mousedown",Lt,!0),document.removeEventListener("contextmenu",Pt,!0),document.removeEventListener("copy",Rt,!0),document.removeEventListener("visibilitychange",Bt),window.removeEventListener("dragstart",At,!0),window.removeEventListener("dragenter",_t,!0),window.removeEventListener("dragover",Dt,!0),window.removeEventListener("dragleave",It,!0),window.removeEventListener("drop",ce,!1),window.removeEventListener("dragend",ce,!0),window.removeEventListener("blur",ce),Pe&&(Pe(),Pe=null),j.hide(),ve.dispose(),Mt.closePrompt(),Tt.close(),K.dismissAll(),Ee.dispose())}function be(t){if(!pe())return ee(),Promise.resolve(null);try{return chrome.runtime.sendMessage(t).then(e=>e,()=>(pe()||ee(),null))}catch{return ee(),Promise.resolve(null)}}function F(t){be(t)}async function St(t){try{if(navigator.clipboard&&typeof navigator.clipboard.writeText=="function")return await navigator.clipboard.writeText(t),!0}catch{}try{let e=document.createElement("textarea");e.value=t,e.style.position="fixed",e.style.opacity="0",e.style.pointerEvents="none",(document.body||document.documentElement).appendChild(e),e.select();let n=document.execCommand("copy");return e.remove(),n}catch{return!1}}function Ct(t){let e=atob(t),n=new Uint8Array(e.length);for(let o=0;o<e.length;o++)n[o]=e.charCodeAt(o);return new Blob([n],{type:"image/png"})}async function pn(t){try{if(typeof navigator<"u"&&navigator.clipboard&&typeof navigator.clipboard.write=="function"&&typeof ClipboardItem<"u")return await navigator.clipboard.write([new ClipboardItem({"image/png":t})]),!0}catch{}return!1}async function mn(t){try{if(typeof navigator<"u"&&navigator.clipboard&&typeof navigator.clipboard.write=="function"&&typeof ClipboardItem<"u")return await navigator.clipboard.write([new ClipboardItem({"image/png":t})]),!0}catch{}return!1}var K=new Ne(t=>{F({type:"CANCEL_JOB",jobId:t})}),Tt=new _e,ve=new Ie,Mt=new Ae((t,e)=>{St(t),F({type:"COLOR_PICKED",hex:t,rgb:e}),K.update({jobId:`color_${Date.now().toString(36)}`,category:"color",accentColor:t,phase:"done",percent:100,label:`Copied ${t}`,detail:e||"Copied hex color to clipboard"})},t=>{K.update({jobId:`color_err_${Date.now().toString(36)}`,category:"color",phase:"error",percent:0,label:"Color picker unavailable",error:t})}),Ee=new De(t=>{F({type:"DOWNLOAD_SHELF_PNG",shelfToken:t})},t=>{F({type:"DISMISS_IMAGE_SHELF",shelfToken:t})},t=>{F({type:"SELECT_SHELF_ITEM",shelfToken:t})},()=>{F({type:"CLEAR_ALL_IMAGE_SHELF"})});async function un(t){if(!pe()){ee();return}let e;try{e=chrome.runtime.connect({name:et})}catch{ee();return}let n=!1;e.onDisconnect.addListener(()=>{n=!0});let o=i=>{n||e.postMessage(i)};try{o({type:"DROP_VIDEO_START",filename:t.name||"dropped_video.mp4",mimeType:t.type||"video/mp4",totalBytes:t.size});for(let i=0;i<t.size;i+=wt){if(n||R)return;let s=t.slice(i,Math.min(t.size,i+wt)),c=await we(s);o({type:"DROP_VIDEO_CHUNK",base64Chunk:c})}!n&&!R&&o({type:"DROP_VIDEO_END"})}catch{try{e.disconnect()}catch{}}}async function fn(t,e){if(!pe()){ee();return}try{let n=await we(t);F({type:"DROP_IMAGE_BASE64",mode:e,mimeType:t.type||"image/png",base64Data:n,filename:t.name||"dropped_image.png"})}catch{K.update({jobId:`drop_img_err_${Date.now().toString(36)}`,category:"image",phase:"error",percent:0,label:"Could not read image",error:`Failed to read ${t.name||"dropped image"}.`})}}var j=new Le(t=>{un(t)},(t,e)=>{fn(t,e)},t=>{K.update({jobId:`drop_err_${Date.now().toString(36)}`,category:"media",phase:"error",percent:0,label:"Unsupported file dropped",error:`${t} is not a supported video or image.`})});function At(){Re=!0,j.hide()}function _t(t){if(!t.isTrusted||R||!de)return;let e=Ue(t,Re);e&&j.show(e)}function Dt(t){if(!t.isTrusted||R||!de)return;let e=Ue(t,Re);e&&j.show(e)}function It(t){R||t.relatedTarget===null&&t.clientX<=0&&t.clientY<=0&&j.hide()}function ce(){Re=!1,j.hide()}function Nt(t){let{video:e,isOverlayHit:n}=Ye(t.clientX,t.clientY,t.target);xe=e?new WeakRef(e):null,Et!==n&&(Et=n,F({type:"CONTEXT_TARGET_HINT",hasOverlayVideo:n}))}function Lt(t){!t.isTrusted||R||t.button===2&&Nt(t)}async function kt(t,e){if(e.startsWith("data:image/")){let n=e.indexOf(",");if(n>0)return{mimeType:e.slice(5,n).split(";")[0]||"image/png",base64Data:e.slice(n+1)}}if(e.startsWith("blob:"))try{let n=await fetch(e);if(n.ok){let o=await n.blob();if(o.size>0){let i=await we(o);return{mimeType:o.type||"image/png",base64Data:i}}}}catch{}try{let n=t.naturalWidth||Math.round(t.clientWidth),o=t.naturalHeight||Math.round(t.clientHeight);if(n>0&&o>0){let i=document.createElement("canvas");i.width=n,i.height=o;let s=i.getContext("2d");if(s){s.drawImage(t,0,0,n,o);let c=await new Promise(r=>i.toBlob(r,"image/png"));if(c&&c.size>0)return{mimeType:"image/png",base64Data:await we(c)}}}}catch{}return null}function gn(t){let e=t.currentSrc||t.src;if(!e)return;let n=se(e,window.location.href),o=`qcopy_${Date.now().toString(36)}`,i=(async()=>{if(e.startsWith("data:image/")||e.startsWith("blob:")){let l=await kt(t,e);return l?await be({type:"QUICK_COPY_IMAGE",mimeType:l.mimeType,base64Data:l.base64Data,suggestedFilename:n}):{ok:!1,error:"Could not read image data."}}if(/^https?:\/\//i.test(e))return await be({type:"QUICK_COPY_IMAGE",imageUrl:e,suggestedFilename:n});let r=await kt(t,e);return r?await be({type:"QUICK_COPY_IMAGE",mimeType:r.mimeType,base64Data:r.base64Data,suggestedFilename:n}):{ok:!1,error:"Unsupported image source."}})(),s=i.then(r=>{if(!r||!r.ok||!r.pngBase64)throw new Error(r?.error||"Could not decode image.");return Ct(r.pngBase64)});s.catch(()=>{});let c=pn(s);Promise.all([i,c]).then(async([r,l])=>{if(R)return;if(!r||!r.ok||!r.pngBase64){K.update({jobId:o,category:"image",phase:"error",percent:0,label:"Could not copy image",error:r?.error||"Image could not be copied."});return}let a=l;a||(a=await mn(Ct(r.pngBase64)));let m=r.width&&r.height?`${r.width}\xD7${r.height}`:"",h=r.bytes?Q(r.bytes):"",d=[r.filename||n,m,h].filter(Boolean);K.update({jobId:o,category:"image",phase:a?"done":"error",percent:a?100:0,label:a?"Copied image to clipboard":"Clipboard write blocked",detail:a?d.join(" \xB7 "):void 0,error:a?void 0:"Click Copy on the top-right dock to copy this png."})})}function Pt(t){if(!t.isTrusted||R||(Nt(t),!ye||!t.ctrlKey||t.altKey||t.metaKey||t.button!==2))return;ve.close();let e=null,n=null;if(t.target instanceof HTMLVideoElement?e=t.target:t.target instanceof HTMLImageElement&&(n=Ke(t.clientX,t.clientY,t.target)),!e&&!n){let o=Ye(t.clientX,t.clientY,t.target);o.video?e=o.video:n=Ke(t.clientX,t.clientY,t.target)}if(e){t.preventDefault(),t.stopPropagation(),xe=new WeakRef(e);let o=Number.isFinite(e.duration)&&e.duration>0?e.duration:0;ve.open(t.clientX,t.clientY,{width:e.videoWidth||Math.round(e.clientWidth)||0,height:e.videoHeight||Math.round(e.clientHeight)||0,duration:o,sizeCapMb:qe},i=>{F({type:"QUICK_VIDEO_ACTION",mode:i})});return}n&&(t.preventDefault(),t.stopPropagation(),gn(n))}function we(t){return new Promise((e,n)=>{let o=new FileReader;o.onloadend=()=>{let i=typeof o.result=="string"?o.result:"",s=i.indexOf(",");e(s>=0?i.slice(s+1):i)},o.onerror=()=>n(new Error("Failed to read file")),o.readAsDataURL(t)})}function hn(){let t=window.getSelection();if(!t||t.rangeCount===0)return null;let e=t.anchorNode;if(e instanceof HTMLImageElement)return e;if(e instanceof Element){let n=e.querySelector("img");if(n)return n}try{let o=t.getRangeAt(0).cloneContents().querySelector("img");if(o instanceof HTMLImageElement&&(o.currentSrc||o.src))return o}catch{}return null}function Rt(t){if(!t.isTrusted||R)return;let e=t.clipboardData?.items;if(e)for(let o=0;o<e.length;o++){let i=e[o];if(i.type.startsWith("image/")){let s=i.getAsFile();if(s&&s.size>0){we(s).then(c=>{F({type:"IMAGE_COPIED_BASE64",mimeType:s.type||"image/png",base64Data:c,suggestedFilename:s.name||void 0})}).catch(()=>{});return}}}let n=(document.activeElement instanceof HTMLImageElement?document.activeElement:null)||hn();if(n){let o=n.currentSrc||n.src;if(o)if(o.startsWith("data:image/")){let i=o.indexOf(",");if(i>0){let s=o.slice(5,i).split(";")[0]||"image/png";F({type:"IMAGE_COPIED_BASE64",mimeType:s,base64Data:o.slice(i+1),suggestedFilename:se(void 0,window.location.href)})}}else/^https?:\/\//i.test(o)&&F({type:"IMAGE_COPIED_BY_URL",imageUrl:o,suggestedFilename:se(o,window.location.href)})}}function Ot(){R||be({type:"GET_CONTENT_BOOTSTRAP"}).then(t=>{t&&(window===window.top&&t.state&&(t.state.items.length>0?Ee.show(t.state,!1):Ee.hideFromRemote()),typeof t.dropZoneEnabled=="boolean"&&(de=t.dropZoneEnabled,de||j.hide()),typeof t.imageCompressCapMb=="number"&&j.setImageCompressCapMb(t.imageCompressCapMb),typeof t.ctrlRightClickEnabled=="boolean"&&(ye=t.ctrlRightClickEnabled,ye||ve.close()),typeof t.gifSizeCapMb=="number"&&Number.isFinite(t.gifSizeCapMb)&&(qe=Math.max(1,Math.min(500,Math.round(t.gifSizeCapMb)))))})}function Bt(){document.visibilityState==="visible"&&Ot()}document.addEventListener("mousedown",Lt,{capture:!0,passive:!0});document.addEventListener("contextmenu",Pt,{capture:!0,passive:!1});document.addEventListener("copy",Rt,{capture:!0,passive:!0});if(pe()){try{Pe=at(t=>{R||(ye=t.enableCtrlRightClick,ye||ve.close(),qe=Math.max(1,Math.min(500,Math.round(t.gifDefaults.sizeCapMb||50))),window===window.top&&(de=t.enableVideoDropZone,de||j.hide(),j.setImageCompressCapMb(t.imageShelf.compressCapMb)))})}catch{}chrome.runtime.onMessage.addListener((t,e,n)=>{if(!t||typeof t!="object"||!pe())return!1;try{if(!tt(e,chrome.runtime.id,chrome.runtime.getURL("")))return!1}catch{return ee(),!1}switch(t.type){case"INSPECT_RIGHT_CLICKED_VIDEO":{let o=bt(Je(),t.fallbackSrcUrl);return n(o),!1}case"CAPTURE_VIDEO_FRAME_IN_PAGE":return xt(Je(),t.fallbackSrcUrl).then(o=>{try{n(o)}catch{}}),!0;case"OPEN_CUSTOM_GIF_MODAL":{let o=t.modalToken;return Tt.open(t.metadata,t.settings,i=>{F({type:"START_CUSTOM_GIF_JOB",modalToken:o,options:i})}),n({ok:!0}),!1}case"JOB_PROGRESS_UPDATE":return K.update(t.update),!1;case"SHOW_IMAGE_SHELF":return Ee.show(t.state,t.writeToClipboard),n({ok:!0}),!1;case"HIDE_IMAGE_SHELF":return Ee.hideFromRemote(t.shelfToken),n({ok:!0}),!1;case"COPY_TEXT_TO_CLIPBOARD":return St(t.text).then(o=>{K.update({jobId:`copy_${Date.now().toString(36)}`,category:t.category??"link",accentColor:t.accentColor,phase:o?"done":"error",percent:o?100:0,label:o?t.label:"Could not copy to clipboard",detail:o?t.detail:void 0,error:o?void 0:"Clipboard write was blocked on this page."})}),n({ok:!0}),!1;case"OPEN_EYE_DROPPER":return Mt.start(),n({ok:!0}),!1;case"CAPTURE_VIDEO_IN_PAGE":return vt(t.jobId,Je(),t.options,t.fallbackSrcUrl).then(o=>{try{n(o)}catch{}}),!0;case"CANCEL_IN_PAGE_CAPTURE":return yt(t.jobId),!1;default:return!1}})}Ot();window===window.top&&(document.addEventListener("visibilitychange",Bt),window.addEventListener("dragstart",At,{capture:!0,passive:!0}),window.addEventListener("dragenter",_t,{capture:!0,passive:!0}),window.addEventListener("dragover",Dt,{capture:!0,passive:!0}),window.addEventListener("dragleave",It,{capture:!0,passive:!0}),window.addEventListener("drop",ce,{capture:!1,passive:!0}),window.addEventListener("dragend",ce,{capture:!0,passive:!0}),window.addEventListener("blur",ce,{passive:!0}));})();
