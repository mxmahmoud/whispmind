__d(function(g,r,i,a,m,e,d){'use strict';m.exports=r(d[0])},35,[62]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.Island=function(c){const u=(0,n.c)(3),{page:o,children:f}=c;if("undefined"!=typeof document)return f;let l;u[0]!==f||u[1]!==o?(l=(0,t.jsx)("div",{id:"page","data-page":o,children:f}),u[0]=f,u[1]=o,u[2]=l):l=u[2];return l};var n=r(d[0]),t=r(d[1])},36,[35,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),_e.SitePage=function(n){const o=(0,e.c)(8),{locale:u,texts:f}=n;let _,x,j,S,p,v;o[0]===Symbol.for("react.memo_cache_sentinel")?(_=[],o[0]=_):_=o[0];(0,t.useEffect)(E,_),o[1]===Symbol.for("react.memo_cache_sentinel")?(x=(0,P.jsx)(T.SmallHeads,{}),j=(0,P.jsx)(M.Header,{}),o[1]=x,o[2]=j):(x=o[1],j=o[2]);o[3]===Symbol.for("react.memo_cache_sentinel")?(S=(0,P.jsxs)(s.default,{role:"main",id:"content",children:[(0,P.jsx)(h.Opening,{}),Object.entries(R).map(k)]}),o[3]=S):S=o[3];o[4]===Symbol.for("react.memo_cache_sentinel")?(p=(0,P.jsx)(t.Suspense,{children:(0,P.jsx)(l.Ending,{})}),o[4]=p):p=o[4];o[5]!==u||o[6]!==f?(v=(0,P.jsxs)(c.TextsProvider,{locale:u,texts:f,children:[x,j,S,p]}),o[5]=u,o[6]=f,o[7]=v):v=o[7];return v};var e=r(d[0]);r(d[1]);var n,t=r(d[2]),o=r(d[3]),s=(n=o)&&n.__esModule?n:{default:n},c=r(d[4]),l=r(d[5]),u=r(d[6]),f=r(d[7]),_=r(d[8]),h=r(d[9]),x=r(d[10]),j=r(d[11]),S=r(d[12]),p=r(d[13]),v=r(d[14]),b=r(d[15]),T=r(d[16]),y=r(d[17]),M=r(d[18]),P=r(d[19]);const R={Tips:p.Tips,Together:v.Together,Rooms:j.Rooms,Walk:b.Walk,Rain:x.Rain,Night:_.Night,Functions:u.Functions,Moving:f.Moving,Start:S.Start};function k(e){const[n,o]=e;return(0,P.jsx)(t.Suspense,{children:(0,P.jsx)(o,{})},n)}function E(){const e=[(0,y.glideToLinks)(),(0,y.arriveBeforePrint)()];return()=>e.forEach(O)}function O(e){return e()}},37,[35,55,9,56,58,115,166,171,173,176,196,201,203,208,210,214,61,217,218,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"day",{enumerable:!0,get:function(){return s}});const s={hours:'The hours of the day',date:'Thursday, 15 April 2027',replay:'Show again',recording:{close:'Close the recording',play:'Play',pause:'Pause',place:'Place in the recording',at:'{at} of {all} seconds',large:'Full screen',playWithSound:'Play with sound',soundOff:'Turn the sound off',soundOn:'Turn the sound on',subtitles:'English subtitles',length:{silent:'{seconds} seconds, without sound',sound:'{seconds} seconds, with sound'},voices:'The voices are synthetic.',spoken:'Read what is said',failed:'The recording could not be loaded. Check your internet connection.',note:'The recordings show the real app with the made-up hotel of this page; a few details differ. There, lists are called databases. In them the answers of the AI and the web search are scripted, and waiting is cut out.'}}},38,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {},55,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return C}});var o=r(d[0]),n=r(d[1]),t=e(r(d[2])),l=e(r(d[3])),s=e(r(d[4])),u=r(d[5]),p=e(r(d[6])),S=e(r(d[7])),c=e(r(d[8])),R=e(r(d[9])),f=e(r(d[10]));const h=new Set([...n.defaultProps,...n.accessibilityProps,...n.clickProps,...n.focusProps,...n.keyboardProps,...n.mouseProps,...n.touchProps,...n.styleProps,"disabled","href","lang","onScroll","onWheel","pointerEvents"]),C=e=>{const{hrefAttrs:n,onLayout:R,onMoveShouldSetResponder:C,onMoveShouldSetResponderCapture:y,onResponderEnd:v,onResponderGrant:x,onResponderMove:P,onResponderReject:w,onResponderRelease:_,onResponderStart:M,onResponderTerminate:k,onResponderTerminationRequest:j,onScrollShouldSetResponder:D,onScrollShouldSetResponderCapture:T,onSelectionChangeShouldSetResponder:E,onSelectionChangeShouldSetResponderCapture:L,onStartShouldSetResponder:q,onStartShouldSetResponderCapture:z,ref:A,unstable_type:G}=e,I=(0,o.useContext)(f.default),O=(0,o.useRef)(null),{direction:W}=(0,u.useLocaleContext)(),$=null!=e.href?"a":"div";(0,s.default)(O,$,R),(0,S.default)(O,{onMoveShouldSetResponder:C,onMoveShouldSetResponderCapture:y,onResponderEnd:v,onResponderGrant:x,onResponderMove:P,onResponderReject:w,onResponderRelease:_,onResponderStart:M,onResponderTerminate:k,onResponderTerminationRequest:j,onScrollShouldSetResponder:D,onScrollShouldSetResponderCapture:T,onSelectionChangeShouldSetResponder:E,onSelectionChangeShouldSetResponderCapture:L,onStartShouldSetResponder:q,onStartShouldSetResponderCapture:z});const B=null!=e.lang?(0,u.getLocaleDirection)(e.lang):null,H=e.dir||B,N=H||W,V=(0,t.default)(e,h);if(V.dir=H,"button"!==G&&"reset"!==G&&"submit"!==G||(V.type=G),V.style=[b.view$raw,I&&b.inline,e.style],null!=e.href&&null!=n){const{download:e,rel:o,target:t}=n;null!=e&&(V.download=e),null!=o&&(V.rel=o),"string"==typeof t&&(V.target="_"!==t.charAt(0)?"_"+t:t)}const F=(0,p.default)(O,l.default,A);return V.ref=F,(0,c.default)($,V,{writingDirection:N})};C.displayName="View";const b=R.default.create({view$raw:{alignContent:"flex-start",alignItems:"stretch",backgroundColor:"transparent",border:"0 solid black",boxSizing:"border-box",display:"flex",flexBasis:"auto",flexDirection:"column",flexShrink:0,listStyle:"none",margin:0,minHeight:0,minWidth:0,padding:0,position:"relative",textDecoration:"none",zIndex:0},inline:{display:"inline-flex"}})},56,[9,63,64,65,71,73,75,77,84,89,114]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"base",{enumerable:!0,get:function(){return u}}),Object.defineProperty(_e,"siteUrl",{enumerable:!0,get:function(){return f}}),Object.defineProperty(_e,"inSite",{enumerable:!0,get:function(){return l}}),Object.defineProperty(_e,"imprint",{enumerable:!0,get:function(){return o}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e};const u=n.default.base,f=n.default.url&&n.default.url+n.default.base,l=e=>u+e,o=n.default.imprint},57,[116]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"pathOf",{enumerable:!0,get:function(){return o}}),Object.defineProperty(e,"fill",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"fillWith",{enumerable:!0,get:function(){return l}}),e.TextsProvider=function(n){const o=(0,t.c)(6),{locale:u,texts:l,children:f}=n;let b;o[0]!==u||o[1]!==l?(b={locale:u,texts:l},o[0]=u,o[1]=l,o[2]=b):b=o[2];const p=b;let x;o[3]!==f||o[4]!==p?(x=(0,c.jsx)(s,{value:p,children:f}),o[3]=f,o[4]=p,o[5]=x):x=o[5];return x},Object.defineProperty(e,"useTexts",{enumerable:!0,get:function(){return b}}),Object.defineProperty(e,"useLocale",{enumerable:!0,get:function(){return p}});var t=r(d[0]),n=r(d[1]),c=r(d[2]);const o={en:'/',de:'/de/'},u=(t,n)=>t.replace(/\{(\w+)\}/g,(t,c)=>String(n[c]??t)),l=(t,o)=>t.split(/\{(\w+)\}/).map((t,u)=>u%2?(0,c.jsx)(n.Fragment,{children:o[t]},t):t),s=(0,n.createContext)(null);function f(){const t=(0,n.use)(s);if(!t)throw new Error('useTexts and useLocale need a TextsProvider around them');return t}const b=()=>f().texts,p=()=>f().locale},58,[35,9,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"languageLink",{enumerable:!0,get:function(){return h}}),Object.defineProperty(e,"languageScript",{enumerable:!0,get:function(){return l}});var t=r(d[0]),n=r(d[1]);const c='language',h=(h,l="")=>`${t.base}${n.pathOf[h]}?${c}=${h}${l&&`#${l}`}`,l=`(function(){\nvar l=location,h=history,d=document.documentElement,here=d.lang,want=null,how;\nvar chosen=/[?&]${c}=(\\w+)/.exec(l.search);\nif(chosen&&chosen[1]===here){try{localStorage.setItem('${c}',here);h.replaceState(h.state,'',l.pathname+l.hash)}catch(e){}return}\nif(here!=='en')return;\ntry{how=performance.getEntriesByType('navigation')[0].type}catch(e){}\nif(how&&how!=='navigate')return;\ntry{want=localStorage.getItem('${c}')}catch(e){}\nif(!want&&/^de\\b/i.test(navigator.language))want='de';\nif(want!=='de')return;\nd.style.visibility='hidden';\nl.replace('${t.base}${n.pathOf.de}'+l.search+l.hash);\n})()`},59,[57,58]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.css=function(...t){const n={$$css:!0};for(const o of t)if(o)for(const t of o.split(' '))n[t]=t;return n},Object.defineProperty(e,"vars",{enumerable:!0,get:function(){return t}});const t=t=>Object.fromEntries(Object.entries(t).map(([t,n])=>[`--${t}`,String(n)]))},60,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"Button",{enumerable:!0,get:function(){return t.Button}}),Object.defineProperty(e,"Cursor",{enumerable:!0,get:function(){return n.Cursor}}),Object.defineProperty(e,"Film",{enumerable:!0,get:function(){return u.Film}}),Object.defineProperty(e,"Flight",{enumerable:!0,get:function(){return o.Flight}}),Object.defineProperty(e,"flyFrom",{enumerable:!0,get:function(){return o.flyFrom}}),Object.defineProperty(e,"slipFrom",{enumerable:!0,get:function(){return o.slipFrom}}),Object.defineProperty(e,"Fold",{enumerable:!0,get:function(){return c.Fold}}),Object.defineProperty(e,"Head",{enumerable:!0,get:function(){return l.Head}}),Object.defineProperty(e,"SmallHead",{enumerable:!0,get:function(){return l.SmallHead}}),Object.defineProperty(e,"SmallHeads",{enumerable:!0,get:function(){return l.SmallHeads}}),Object.defineProperty(e,"Heading",{enumerable:!0,get:function(){return f.Heading}}),Object.defineProperty(e,"Link",{enumerable:!0,get:function(){return b.Link}}),Object.defineProperty(e,"Phone",{enumerable:!0,get:function(){return p.Phone}}),Object.defineProperty(e,"Picture",{enumerable:!0,get:function(){return P.Picture}}),Object.defineProperty(e,"Recording",{enumerable:!0,get:function(){return y.Recording}}),Object.defineProperty(e,"Section",{enumerable:!0,get:function(){return j.Section}}),Object.defineProperty(e,"Slip",{enumerable:!0,get:function(){return O.Slip}}),Object.defineProperty(e,"SlipDetail",{enumerable:!0,get:function(){return O.SlipDetail}}),Object.defineProperty(e,"SlipPerson",{enumerable:!0,get:function(){return O.SlipPerson}}),Object.defineProperty(e,"SlipTitle",{enumerable:!0,get:function(){return O.SlipTitle}}),Object.defineProperty(e,"Stop",{enumerable:!0,get:function(){return S.Stop}}),Object.defineProperty(e,"Text",{enumerable:!0,get:function(){return s.Text}}),Object.defineProperty(e,"Tick",{enumerable:!0,get:function(){return F.Tick}}),Object.defineProperty(e,"Topic",{enumerable:!0,get:function(){return H.Topic}});var t=r(d[0]),n=r(d[1]),u=r(d[2]),o=r(d[3]),c=r(d[4]),l=r(d[5]),f=r(d[6]),b=r(d[7]),p=r(d[8]),P=r(d[9]),y=r(d[10]),j=r(d[11]),O=r(d[12]),S=r(d[13]),s=r(d[14]),F=r(d[15]),H=r(d[16])},61,[118,130,132,142,135,144,146,147,149,151,152,154,156,158,137,161,163]);
__d(function(g,r,i,a,m,e,d){
/**
   * @license React
   * react-compiler-runtime.production.js
   *
   * Copyright (c) Meta Platforms, Inc. and affiliates.
   *
   * This source code is licensed under the MIT license found in the
   * LICENSE file in the root directory of this source tree.
   */
"use strict";var _=r(d[0]).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;e.c=function(N){return _.H.useMemoCache(N)}},62,[9]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"accessibilityProps",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"clickProps",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"defaultProps",{enumerable:!0,get:function(){return o}}),Object.defineProperty(e,"focusProps",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"keyboardProps",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"mouseProps",{enumerable:!0,get:function(){return s}}),Object.defineProperty(e,"styleProps",{enumerable:!0,get:function(){return p}}),Object.defineProperty(e,"touchProps",{enumerable:!0,get:function(){return l}});const o=["children","dataSet","dir","focusable","id","nativeID","ref","suppressHydrationWarning","tabIndex","testID","title"],n=["accessibilityHint","accessibilityLabel","accessibilityLabelledBy","accessibilityLiveRegion","accessibilityRole","accessibilityState","accessibilityValue","aria-activedescendant","aria-atomic","aria-autocomplete","aria-busy","aria-checked","aria-colcount","aria-colindex","aria-colspan","aria-controls","aria-current","aria-describedby","aria-description","aria-details","aria-disabled","aria-errormessage","aria-expanded","aria-flowto","aria-haspopup","aria-hidden","aria-invalid","aria-keyshortcuts","aria-label","aria-labelledby","aria-level","aria-live","aria-modal","aria-multiline","aria-multiselectable","aria-orientation","aria-owns","aria-placeholder","aria-posinset","aria-pressed","aria-readonly","aria-required","aria-roledescription","aria-rowcount","aria-rowindex","aria-rowspan","aria-selected","aria-setsize","aria-sort","aria-valuemax","aria-valuemin","aria-valuenow","aria-valuetext","inert","role"],t=["onAuxClick","onClick","onContextMenu","onGotPointerCapture","onLostPointerCapture","onPointerCancel","onPointerDown","onPointerEnter","onPointerLeave","onPointerMove","onPointerOut","onPointerOver","onPointerUp"],u=["onBlur","onFocus"],c=["onKeyDown","onKeyDownCapture","onKeyUp","onKeyUpCapture"],s=["onMouseDown","onMouseEnter","onMouseLeave","onMouseMove","onMouseOut","onMouseOver","onMouseUp"],l=["onTouchCancel","onTouchCancelCapture","onTouchEnd","onTouchEndCapture","onTouchMove","onTouchMoveCapture","onTouchStart","onTouchStartCapture"],p=["style"]},63,[]);
__d(function(g,r,i,a,m,e,d){"use strict";function t(t,n){const o={};for(const u in t)t.hasOwnProperty(u)&&n.has(u)&&(o[u]=t[u]);return o}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}})},64,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return n}});var e,u=r(d[0]),t=(e=u)&&e.__esModule?e:{default:e};function n(e){null!=e&&(e.measure=u=>t.default.measure(e,u),e.measureLayout=(u,n,o)=>t.default.measureLayout(e,u,o,n),e.measureInWindow=u=>t.default.measureInWindow(e,u),e.setNativeProps=()=>{})}},65,[66]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return c}});var t=e(r(d[0])),o=e(r(d[1]));const s=Object.prototype.hasOwnProperty,n=e=>{const t=e.offsetHeight,o=e.offsetWidth;let s=e.offsetLeft,n=e.offsetTop,f=window.scrollX,l=window.scrollY,c=e.offsetParent;for(;1===c?.nodeType;)s+=c.offsetLeft+c.clientLeft,n+=c.offsetTop+c.clientTop,f+=c.scrollLeft,l+=c.scrollTop,c=c.offsetParent;return{width:o,height:t,top:n-l,left:s-f,offsetTop:n,offsetLeft:s}},f=(e,t,o)=>{const s=t||e?.parentElement||e?.getRootNode().host;e&&s&&setTimeout(()=>{if(e.isConnected&&s.isConnected){const t=n(e),f=n(s),l=t.offsetLeft-f.offsetLeft,c=t.offsetTop-f.offsetTop;o(l,c,t.width,t.height,t.left,t.top)}},0)},l=new Set(["A","BODY","INPUT","SELECT","TEXTAREA"]),c={blur(e){try{e.blur()}catch{}},focus(e){try{const t=e.nodeName;null!=e.getAttribute("tabIndex")||!0===e.isContentEditable||l.has(t)||e.setAttribute("tabIndex","-1"),e.focus()}catch{}},measure(e,t){f(e,null,t)},measureInWindow(e,o){e&&setTimeout(()=>{const s=(0,t.default)(e);null!=s?o(s.left,s.top,s.width,s.height):(console.warn("measureInWindow cannot measure node",e),o())},0)},measureLayout(e,t,o,s){f(e,t,(e,t,o,n)=>s(e,t,o,n))},updateView(e,t){for(const n in t){if(!s.call(t,n))continue;const f=t[n];switch(n){case"style":(0,o.default)(e,f);break;case"class":case"className":e.setAttribute("class",f);break;case"text":case"value":e.value=f;break;default:e.setAttribute(n,f)}}},configureNextLayoutAnimation(e,t,o){t()},setLayoutAnimationEnabledExperimental(e){}}},66,[67,68]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}});const t=t=>{if(null!=t){if(1===t.nodeType&&"function"==typeof t.getBoundingClientRect)return t.getBoundingClientRect()}}},67,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return o}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e};function o(e,t){const o=e.style;for(let e in t){if(!t.hasOwnProperty(e))continue;const u=0===e.indexOf("--"),f=(0,n.default)(e,t[e],u);"float"===e&&(e="cssFloat"),u?o.setProperty(e,f):o[e]=f}}},68,[69]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return u}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e};function u(e,t,u){return null==t||"boolean"==typeof t||""===t?"":u||"number"!=typeof t||0===t||(0,n.default)(e)?String(t).trim():t+"px"}},69,[70]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return n}});const t=["animationIterationCount","aspectRatio","borderImageOutset","borderImageSlice","borderImageWidth","columnCount","columns","flex","flexGrow","flexShrink","fontWeight","gridArea","gridColumn","gridColumnEnd","gridColumnStart","gridRow","gridRowEnd","gridRowStart","initialLetter","lineClamp","opacity","order","orphans","scale","tabSize","widows","zIndex","zoom","fillOpacity","floodOpacity","stopOpacity","strokeDasharray","strokeDashoffset","strokeMiterlimit","strokeOpacity","strokeWidth","scaleX","scaleY","scaleZ","shadowOpacity"],o=new Set(t);for(const n of t)o.add("Webkit"+n.charAt(0).toUpperCase()+n.slice(1));function n(t){return o.has(t)}},70,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return c}});var t=r(d[0]),n=e(r(d[1])),u=e(r(d[2]));const o="__reactLayoutHandler";let l=null;function c(e,c,f){const s=(u.default&&void 0!==window.ResizeObserver&&null==l&&(l=new window.ResizeObserver(e=>{e.forEach(e=>{const t=e.target,u=t[o];"function"==typeof u&&n.default.measure(t,(t,n,o,l)=>{const c={nativeEvent:{layout:{x:t,y:n,width:o,height:l}},timeStamp:Date.now()};Object.defineProperty(c.nativeEvent,"target",{enumerable:!0,get:()=>e.target}),u(c)})})})),l);(0,t.useLayoutEffect)(()=>{const t=e.current;null==t||null==f&&null==t[o]||(t[o]=f)},[e,c,f]),(0,t.useLayoutEffect)(()=>{const t=e.current;if(null!=t&&null!=s&&"function"==typeof t[o])return s.observe(t),()=>{s.unobserve(t)}},[e,c,s])}},71,[9,66,72]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}});const t=!("undefined"==typeof window||!window.document?.createElement)},72,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"LocaleProvider",{enumerable:!0,get:function(){return f}}),Object.defineProperty(e,"getLocaleDirection",{enumerable:!0,get:function(){return l}}),Object.defineProperty(e,"useLocaleContext",{enumerable:!0,get:function(){return s}});var t=r(d[0]),n=r(d[1]),o=r(d[2]);const c={direction:"ltr",locale:"en-US"},u=(0,t.createContext)(c);function l(t){return(0,n.isLocaleRTL)(t)?"rtl":"ltr"}function f(n){const{direction:c,locale:f,children:s}=n,b=c||f,P=(0,t.useMemo)(()=>({direction:f?l(f):c,locale:f}),[c,f]);return b?(0,o.jsx)(u.Provider,{children:s,value:P}):s}function s(){return(0,t.useContext)(u)}},73,[9,74,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"isLocaleRTL",{enumerable:!0,get:function(){return o}});const n=new Set(["Arab","Syrc","Samr","Mand","Thaa","Mend","Nkoo","Adlm","Rohg","Hebr"]),t=new Set(["ae","ar","arc","bcc","bqi","ckb","dv","fa","far","glk","he","iw","khw","ks","ku","mzn","nqo","pnb","ps","sd","ug","ur","yi"]),c=new Map;function o(o){const s=c.get(o);if(s)return s;let u=!1;try{const t=new Intl.Locale(o).maximize().script;u=null!=t&&n.has(t)}catch{const n=o.split("-")[0];u=null!=n&&t.has(n)}return c.set(o,u),u}},74,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return f}});var e,t=r(d[0]),u=r(d[1]),n=(e=u)&&e.__esModule?e:{default:e};function f(...e){return(0,t.useMemo)(()=>(0,n.default)(...e),[...e])}},75,[9,76]);
__d(function(g,r,i,a,m,e,d){"use strict";function n(...n){return t=>{n.forEach(n=>{null!=n&&("function"!=typeof n?"object"!=typeof n?console.error(`mergeRefs cannot handle Refs of type boolean, number or string, received ref ${String(n)}`):n.current=t:n(t))})}}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return n}})},76,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return s}});var n=r(d[0]),t=r(d[1]);const u={};let o=0;function l(t){const u=(0,n.useRef)(null);return u.current??=t(),u.current}function s(s,c=u){const S=l(()=>o++),p=(0,n.useRef)(!1);(0,n.useEffect)(()=>((0,t.attachListeners)(),()=>{(0,t.removeNode)(S)}),[S]);const{onMoveShouldSetResponder:f,onMoveShouldSetResponderCapture:R,onScrollShouldSetResponder:h,onScrollShouldSetResponderCapture:v,onSelectionChangeShouldSetResponder:C,onSelectionChangeShouldSetResponderCapture:b,onStartShouldSetResponder:N,onStartShouldSetResponderCapture:_}=c,M=null!=f||null!=R||null!=h||null!=v||null!=C||null!=b||null!=N||null!=_?c:null;(0,n.useEffect)(()=>{const n=s.current;null!=M?((0,t.addNode)(S,n,M),p.current=!0):p.current&&((0,t.removeNode)(S),p.current=!1)},[M,s,S]),(0,n.useDebugValue)({isResponder:s.current===(0,t.getResponderNode)()}),(0,n.useDebugValue)(c)}},77,[9,78]);
__d(function(g,r,_i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"addNode",{enumerable:!0,get:function(){return j}}),Object.defineProperty(_e,"attachListeners",{enumerable:!0,get:function(){return _}}),Object.defineProperty(_e,"getResponderNode",{enumerable:!0,get:function(){return x}}),Object.defineProperty(_e,"removeNode",{enumerable:!0,get:function(){return M}}),Object.defineProperty(_e,"terminateResponder",{enumerable:!0,get:function(){return O}});var n=e(r(d[0])),t=e(r(d[1])),o=r(d[2]),i=r(d[3]),s=r(d[4]);const u={},l=["onStartShouldSetResponderCapture","onStartShouldSetResponder",{bubbles:!0}],c=["onMoveShouldSetResponderCapture","onMoveShouldSetResponder",{bubbles:!0}],f={touchstart:l,mousedown:l,touchmove:c,mousemove:c,scroll:["onScrollShouldSetResponderCapture","onScrollShouldSetResponder",{bubbles:!1}]},p={id:null,idPath:null,node:null},h=new Map;let R=!1,b=0,S={id:null,node:null,idPath:null};const T=new i.ResponderTouchHistoryStore;function v(e){S=e}function P(e){return h.get(e)??u}function C(e){const n=e.type,i=e.target;if("touchstart"===n&&(R=!0),("touchmove"===n||b>1)&&(R=!1),"mousedown"===n&&R||"mousemove"===n&&R||"mousemove"===n&&b<1)return;if(R&&"mouseup"===n)return void(0===b&&(R=!1));const u=(0,o.isStartish)(e)&&(0,s.isPrimaryPointerDown)(e),l=(0,o.isMoveish)(e),c=(0,o.isEndish)(e),f=(0,o.isScroll)(e),h=(0,o.isSelectionChange)(e),C=(0,t.default)(e,T);(u||l||c)&&((0,o.isTouchEvent)(e)?b=e.touches.length:u?b=1:c&&(b=0),T.recordTouchTrack(e,C.nativeEvent));const y=(0,s.getResponderPaths)(e);let E,_=y,j=!1;if(u||l||f&&b>0){const n=S.idPath,t=y.idPath;if(null!=n&&null!=t){const e=(0,s.getLowestCommonAncestor)(n,t);if(null!=e){const n=t.indexOf(e)+(e===S.id?1:0);_={idPath:t.slice(n),nodePath:y.nodePath.slice(n)}}else _=null}null!=_&&(E=w(_,e,C),null!=E&&(N(C,E),j=!0))}if(null!=S.id&&null!=S.node){const{id:t,node:T}=S,{onResponderStart:w,onResponderMove:N,onResponderEnd:y,onResponderRelease:E,onResponderTerminate:_,onResponderTerminationRequest:M}=P(t);if(C.bubbles=!1,C.cancelable=!1,C.currentTarget=T,u)null!=w&&(C.dispatchConfig.registrationName="onResponderStart",w(C));else if(l)null!=N&&(C.dispatchConfig.registrationName="onResponderMove",N(C));else{const t=(0,o.isCancelish)(e)||"contextmenu"===n||(0,o.isBlur)(e)&&i===window||(0,o.isBlur)(e)&&i.contains(T)&&e.relatedTarget!==T||f&&0===b||f&&i.contains(T)&&i!==T||h&&(0,s.hasValidSelection)(e),u=c&&!t&&!(0,s.hasTargetTouches)(T,(0,o.isTouchEvent)(e)?e.touches:null);if(c&&null!=y&&(C.dispatchConfig.registrationName="onResponderEnd",y(C)),u&&(null!=E&&(C.dispatchConfig.registrationName="onResponderRelease",E(C)),v(p)),t){let e=!0;"contextmenu"!==n&&"scroll"!==n&&"selectionchange"!==n||(j?e=!1:null!=M&&(C.dispatchConfig.registrationName="onResponderTerminationRequest",!1===M(C)&&(e=!1))),e&&(null!=_&&(C.dispatchConfig.registrationName="onResponderTerminate",_(C)),v(p),R=!1,b=0)}}}}function w(e,n,t){const o=f[n.type];if(null!=o){const{idPath:i,nodePath:s}=e,u=o[0],l=o[1],{bubbles:c}=o[2],f=function(e,n,o){if(null==e||null==n)return;const s=P(e)[o];if(null!=s&&(t.currentTarget=n,!0===s(t))){return{id:e,node:n,idPath:i.slice(i.indexOf(e))}}};for(let e=i.length-1;e>=0;e--){const n=f(i[e],s[e],u);if(null!=n)return n;if(!0===t.isPropagationStopped())return}if(c)for(let e=0;e<i.length;e++){const n=f(i[e],s[e],l);if(null!=n)return n;if(!0===t.isPropagationStopped())return}else{const e=i[0],t=s[0];if(n.target===t)return f(e,t,l)}}}function N(e,n){const{id:t,node:o}=S,{id:i,node:s}=n,{onResponderGrant:u,onResponderReject:l}=P(i);if(e.bubbles=!1,e.cancelable=!1,e.currentTarget=s,null==t)null!=u&&(e.currentTarget=s,e.dispatchConfig.registrationName="onResponderGrant",u(e)),v(n);else{const{onResponderTerminate:i,onResponderTerminationRequest:c}=P(t);let f=!0;null!=c&&(e.currentTarget=o,e.dispatchConfig.registrationName="onResponderTerminationRequest",!1===c(e)&&(f=!1)),f?(null!=i&&(e.currentTarget=o,e.dispatchConfig.registrationName="onResponderTerminate",i(e)),null!=u&&(e.currentTarget=s,e.dispatchConfig.registrationName="onResponderGrant",u(e)),v(n)):null!=l&&(e.currentTarget=s,e.dispatchConfig.registrationName="onResponderReject",l(e))}}const y=["blur","scroll"],E=["mousedown","mousemove","mouseup","dragstart","touchstart","touchmove","touchend","touchcancel","contextmenu","select","selectionchange"];function _(){n.default&&null==window.__reactResponderSystemActive&&(window.addEventListener("blur",C),E.forEach(e=>{document.addEventListener(e,C)}),y.forEach(e=>{document.addEventListener(e,C,!0)}),window.__reactResponderSystemActive=!0)}function j(e,n,t){(0,s.setResponderId)(n,e),h.set(e,t)}function M(e){S.id===e&&O(),h.has(e)&&h.delete(e)}function O(){const{id:e,node:n}=S;if(null!=e&&null!=n){const{onResponderTerminate:o}=P(e);if(null!=o){const e=(0,t.default)({},T);e.currentTarget=n,o(e)}v(p)}R=!1,b=0}function x(){return S.node}},78,[72,79,80,81,82]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return p}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e},o=r(d[1]);const u=()=>{},c={},s=[];function l(e){return e>20?e%20:e<0?e%20+20:e}const f=(e,t=0)=>t>0&&Math.abs(e-t)>=1?e/t:1;function p(e,t){let p,h,v,y=!1;const X=(0,o.isTouchEvent)(e)?e:void 0,Y=(0,o.isMouseEvent)(e)?e:void 0,P=X?.changedTouches,b=P?.[0],T=e.type,K=!0===(X??Y)?.metaKey,_=!0===(X??Y)?.shiftKey,D=b?.force||0,M=l(b?.identifier||0),E=b?.clientX||Y?.clientX||0,H=b?.clientY||Y?.clientY||0,S=b?.pageX||Y?.pageX||0,j=b?.pageY||Y?.pageY||0,O="function"==typeof e.preventDefault?e.preventDefault.bind(e):u,w=e.timeStamp;function A(e){return Array.from(e).map(e=>({force:e.force,identifier:l(e.identifier),get locationX(){return W(e.clientX)},get locationY(){return k(e.clientY)},pageX:e.pageX,pageY:e.pageY,target:e.target,timestamp:w}))}if(null!=P)h=A(P),v=null!=X?.touches?A(X.touches):s;else{const t=[{force:D,identifier:M,get locationX(){return W(E)},get locationY(){return k(H)},pageX:S,pageY:j,target:e.target,timestamp:w}];h=t,v="mouseup"===T||"dragstart"===T?s:t}const C={bubbles:!0,cancelable:!0,currentTarget:null,defaultPrevented:e.defaultPrevented,dispatchConfig:c,eventPhase:e.eventPhase,isDefaultPrevented(){return e.defaultPrevented},isPropagationStopped(){return y},isTrusted:e.isTrusted,nativeEvent:{altKey:!1,ctrlKey:!1,metaKey:K,shiftKey:_,changedTouches:h,force:D,identifier:M,get locationX(){return W(E)},get locationY(){return k(H)},pageX:S,pageY:j,target:e.target,timestamp:w,touches:v,type:T},persist:u,preventDefault:O,stopPropagation(){y=!0},target:e.target,timeStamp:w,touchHistory:t.touchHistory};function W(e){const t=C.currentTarget;if(p=p||(0,n.default)(t),p&&null!=t){const n=t.offsetWidth;return(e-p.left)/f(p.width,n)}}function k(e){const t=C.currentTarget;if(p=p||(0,n.default)(t),p&&null!=t){const n=t.offsetHeight;return(e-p.top)/f(p.height,n)}}return C}},79,[67,80]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"MOUSE_CANCEL",{enumerable:!0,get:function(){return o}}),Object.defineProperty(e,"MOUSE_DOWN",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"MOUSE_MOVE",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"MOUSE_UP",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"SCROLL",{enumerable:!0,get:function(){return p}}),Object.defineProperty(e,"SELECT",{enumerable:!0,get:function(){return s}}),Object.defineProperty(e,"SELECTION_CHANGE",{enumerable:!0,get:function(){return O}}),Object.defineProperty(e,"TOUCH_CANCEL",{enumerable:!0,get:function(){return l}}),Object.defineProperty(e,"TOUCH_END",{enumerable:!0,get:function(){return b}}),Object.defineProperty(e,"TOUCH_MOVE",{enumerable:!0,get:function(){return f}}),Object.defineProperty(e,"TOUCH_START",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"isBlur",{enumerable:!0,get:function(){return _}}),Object.defineProperty(e,"isCancelish",{enumerable:!0,get:function(){return h}}),Object.defineProperty(e,"isEndish",{enumerable:!0,get:function(){return j}}),Object.defineProperty(e,"isMouseEvent",{enumerable:!0,get:function(){return S}}),Object.defineProperty(e,"isMoveish",{enumerable:!0,get:function(){return P}}),Object.defineProperty(e,"isScroll",{enumerable:!0,get:function(){return E}}),Object.defineProperty(e,"isSelectionChange",{enumerable:!0,get:function(){return C}}),Object.defineProperty(e,"isStartish",{enumerable:!0,get:function(){return y}}),Object.defineProperty(e,"isTouchEvent",{enumerable:!0,get:function(){return T}});const t="mousedown",n="mousemove",u="mouseup",o="dragstart",c="touchstart",f="touchmove",b="touchend",l="touchcancel",p="scroll",s="select",O="selectionchange";function y(t){return"touchstart"===t.type||"mousedown"===t.type}function P(t){return"touchmove"===t.type||"mousemove"===t.type}function j(t){return"touchend"===t.type||"mouseup"===t.type||h(t)}function h(t){return"touchcancel"===t.type||"dragstart"===t.type}function E(t){return t.type===p}function C(t){return"select"===t.type||"selectionchange"===t.type}function _(t){return"blur"===t.type}function S(t){return"button"in t}function T(t){return"changedTouches"in t}},80,[]);
__d(function(g,r,_i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"ResponderTouchHistoryStore",{enumerable:!0,get:function(){return T}});var t=r(d[0]);function i(t){return{touchActive:!0,startPageX:t.pageX,startPageY:t.pageY,startTimeStamp:t.timestamp,currentPageX:t.pageX,currentPageY:t.pageY,currentTimeStamp:t.timestamp,previousPageX:t.pageX,previousPageY:t.pageY,previousTimeStamp:t.timestamp}}function n(t,i){t.touchActive=!0,t.startPageX=i.pageX,t.startPageY=i.pageY,t.startTimeStamp=i.timestamp,t.currentPageX=i.pageX,t.currentPageY=i.pageY,t.currentTimeStamp=i.timestamp,t.previousPageX=i.pageX,t.previousPageY=i.pageY,t.previousTimeStamp=i.timestamp}function c({identifier:t}){return null==t&&console.error("Touch object is missing identifier."),t}function o(t,o){const u=c(t),s=o.touchBank[u];s?n(s,t):o.touchBank[u]=i(t),o.mostRecentTimeStamp=t.timestamp}function u(t,i){const n=i.touchBank[c(t)];n?(n.touchActive=!0,n.previousPageX=n.currentPageX,n.previousPageY=n.currentPageY,n.previousTimeStamp=n.currentTimeStamp,n.currentPageX=t.pageX,n.currentPageY=t.pageY,n.currentTimeStamp=t.timestamp,i.mostRecentTimeStamp=t.timestamp):console.warn("Cannot record touch move without a touch start.\n",`Touch Move: ${p(t)}\n`,`Touch Bank: ${h(i)}`)}function s(t,i){const n=i.touchBank[c(t)];n?(n.touchActive=!1,n.previousPageX=n.currentPageX,n.previousPageY=n.currentPageY,n.previousTimeStamp=n.currentTimeStamp,n.currentPageX=t.pageX,n.currentPageY=t.pageY,n.currentTimeStamp=t.timestamp,i.mostRecentTimeStamp=t.timestamp):console.warn("Cannot record touch end without a touch start.\n",`Touch End: ${p(t)}\n`,`Touch Bank: ${h(i)}`)}function p(t){return JSON.stringify({identifier:t.identifier,pageX:t.pageX,pageY:t.pageY,timestamp:t.timestamp})}function h(t){const{touchBank:i}=t;let n=JSON.stringify(i.slice(0,20));return i.length>20&&(n+=" (original size: "+i.length+")"),n}var T=class{constructor(){this._touchHistory={touchBank:[],numberActiveTouches:0,indexOfSingleActiveTouch:-1,mostRecentTimeStamp:0}}recordTouchTrack(i,n){const c=this._touchHistory;if((0,t.isMoveish)(i))n.changedTouches.forEach(t=>u(t,c));else if((0,t.isStartish)(i)){if(n.changedTouches.forEach(t=>o(t,c)),c.numberActiveTouches=n.touches.length,1===c.numberActiveTouches){const t=n.touches[0];null!=t&&(c.indexOfSingleActiveTouch=t.identifier)}}else if((0,t.isEndish)(i)&&(n.changedTouches.forEach(t=>s(t,c)),c.numberActiveTouches=n.touches.length,1===c.numberActiveTouches)){const{touchBank:t}=c;for(let i=0;i<t.length;i++){const n=t[i];if(n?.touchActive){c.indexOfSingleActiveTouch=i;break}}}}get touchHistory(){return this._touchHistory}}},81,[80]);
__d(function(g,r,_i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"getLowestCommonAncestor",{enumerable:!0,get:function(){return p}}),Object.defineProperty(_e,"getResponderPaths",{enumerable:!0,get:function(){return s}}),Object.defineProperty(_e,"hasTargetTouches",{enumerable:!0,get:function(){return h}}),Object.defineProperty(_e,"hasValidSelection",{enumerable:!0,get:function(){return b}}),Object.defineProperty(_e,"isPrimaryPointerDown",{enumerable:!0,get:function(){return y}}),Object.defineProperty(_e,"setResponderId",{enumerable:!0,get:function(){return f}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e},o=r(d[1]);const u="__reactResponderId";function c(e){if("selectionchange"===e.type){const e=window.getSelection()?.anchorNode;return i(e)}return e.composedPath()}function i(e){const t=[];for(;null!=e&&e!==document.body;)t.push(e),e=e.parentNode;return t}function l(e){return null!=e?e[u]:null}function f(e,t){null!=e&&(e[u]=t)}function s(e){const t=[],n=[],o=c(e);for(const e of o){const o=l(e);null!=o&&(t.push(o),n.push(e))}return{idPath:t,nodePath:n}}function p(e,t){let n=e.length,o=t.length;if(0===n||0===o||e[n-1]!==t[o-1])return null;let u=e[0],c=0,i=t[0],l=0;n-o>0&&(c=n-o,u=e[c],n=o),o-n>0&&(l=o-n,i=t[l],o=n);let f=n;for(;f--;){if(u===i)return u;u=e[++c],i=t[++l]}return null}function h(e,t){if(!t||0===t.length)return!1;for(let n=0;n<t.length;n++){const o=t[n]?.target;if(null!=o&&e.contains(o))return!0}return!1}function b(e){if("selectionchange"===e.type)return(0,n.default)();if("select"!==e.type)return!1;try{const{selectionStart:t,selectionEnd:n}=e.target;if("number"==typeof t&&"number"==typeof n)return t!==n}catch{}return!0}function y(e){const{type:t}=e;if("touchstart"===t||"touchmove"===t)return!0;if(!(0,o.isMouseEvent)(e))return!1;const{altKey:n,button:u,buttons:c,ctrlKey:i}=e;return("mousedown"===t&&(0===u||1===c)||"mousemove"===t&&1===c)&&(!1===n&&!1===i)}},82,[83,80]);
__d(function(g,r,i,a,m,e,d){"use strict";function n(){const n=window.getSelection();if(null==n)return!1;const o=n.toString(),t=n.anchorNode,u=n.focusNode,c=t?.nodeType===window.Node.TEXT_NODE||u?.nodeType===window.Node.TEXT_NODE;return o.length>=1&&"\n"!==o&&!0===c}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return n}})},83,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return u}});var t=r(d[0]),n=e(r(d[1])),o=e(r(d[2])),l=r(d[3]),c=r(d[4]);const u=(e,u,s,...f)=>{let _;null!=u&&e?.constructor===String&&(_=n.default.propsToAccessibilityComponent(u));const p=_||e,b=(0,o.default)(p,u,s),j=(0,t.createElement)(p,b,...f);return b.dir?(0,c.jsx)(l.LocaleProvider,{children:j,direction:b.dir,locale:b.lang}):j}},84,[9,85,88,73,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return n}});var t=e(r(d[0])),o=e(r(d[1]));const n={propsToAccessibilityComponent:t.default,propsToAriaRole:o.default}},85,[86,87]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return u}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e};const o={article:"article",banner:"header",blockquote:"blockquote",button:"button",code:"code",complementary:"aside",contentinfo:"footer",deletion:"del",emphasis:"em",figure:"figure",insertion:"ins",form:"form",list:"ul",listitem:"li",main:"main",navigation:"nav",paragraph:"p",region:"section",strong:"strong"},l={},u=(e=l)=>{if("label"===(e.role||e.accessibilityRole))return"label";const t=(0,n.default)(e);if(t){if("heading"===t){const t=e["aria-level"];return null!=t?`h${t}`:"h1"}return o[t]}}},86,[87]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}});const n={adjustable:"slider",button:"button",header:"heading",image:"img",imagebutton:null,keyboardkey:null,label:null,link:"link",none:"presentation",search:"search",summary:"region",text:null},t=({accessibilityRole:t,role:l})=>{const u=l||t;if(u){const t=n[u];if(null!==t)return t||u}}},87,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return p}});var l=e(r(d[0])),n=e(r(d[1])),t=e(r(d[2]));const o={},u=/[A-Z]/g,s=Object.prototype.hasOwnProperty;function c(e){return"-"+e.toLowerCase()}function b(e){return e.replace(u,c)}const y=l.default.create({auto:{pointerEvents:"auto"},"box-none":{pointerEvents:"box-none"},"box-only":{pointerEvents:"box-only"},none:{pointerEvents:"none"}}),p=(e,u,c)=>{u||(u=o);const{"aria-disabled":p,"aria-hidden":x,dataSet:f,disabled:v,focusable:h,id:w,nativeID:A,pointerEvents:k,style:E,tabIndex:I,testID:_,accessibilityHint:L,accessibilityLabel:O,accessibilityLabelledBy:j,accessibilityLiveRegion:P,accessibilityState:R,accessibilityValue:D,accessibilityActions:M,accessibilityRole:S,onAccessibilityAction:B,role:C,...H}=u,N=R??o,T=D??o;null==H["aria-busy"]&&null!=N.busy&&(H["aria-busy"]=N.busy),null==H["aria-checked"]&&null!=N.checked&&(H["aria-checked"]=N.checked),null==H["aria-description"]&&null!=L&&(H["aria-description"]=L),null==H["aria-expanded"]&&null!=N.expanded&&(H["aria-expanded"]=N.expanded),null==H["aria-label"]&&null!=O&&(H["aria-label"]=O),null==H["aria-labelledby"]&&null!=j&&(H["aria-labelledby"]=Array.isArray(j)?(0,t.default)(j," "):j),null==H["aria-live"]&&null!=P&&(H["aria-live"]="none"===P?"off":P),null==H["aria-selected"]&&null!=N.selected&&(H["aria-selected"]=N.selected),null==H["aria-valuemax"]&&null!=T.max&&(H["aria-valuemax"]=T.max),null==H["aria-valuemin"]&&null!=T.min&&(H["aria-valuemin"]=T.min),null==H["aria-valuenow"]&&null!=T.now&&(H["aria-valuenow"]=T.now),null==H["aria-valuetext"]&&null!=T.text&&(H["aria-valuetext"]=T.text),(!0===p||null==p&&!0===N.disabled)&&(H["aria-disabled"]=!0),!0===x&&(H["aria-hidden"]=!0);const V=n.default.propsToAriaRole(u);if(null!=V){"heading"===V&&("h1"===e||"h2"===e||"h3"===e||"h4"===e||"h5"===e||"h6"===e)||(H.role="none"===V?"presentation":V)}if(null!=f)for(const e in f)if(s.call(f,e)){const l=b(e),n=f[e];null!=n&&(H[`data-${l}`]=n)}"string"!=typeof e?null!=v&&(H.disabled=v):!0!==v||"button"!==e&&"fieldset"!==e&&"input"!==e&&"optgroup"!==e&&"option"!==e&&"select"!==e&&"textarea"!==e||(H.disabled=!0),0===I||"0"===I||-1===I||"-1"===I?H.tabIndex=I:!1===h?H.tabIndex="-1":"a"!==e&&"button"!==e&&"input"!==e&&"select"!==e&&"textarea"!==e&&(!0!==h&&"button"!==V&&"checkbox"!==V&&"link"!==V&&"radio"!==V&&"textbox"!==V&&"switch"!==V||(H.tabIndex="0"));let[Z,$]=l.default.resolve([E,k&&y[k]],c);const q=$?.pointerEvents;"box-none"!==q&&"box-only"!==q||([Z,$]=l.default.resolve([E,y[q]],c)),Z&&(H.className=Z),$&&(H.style=$);const z=w??A;return null!=z&&(H.id=z),null!=_&&(H["data-testid"]=_),null==H.type&&"button"===e&&(H.type="button"),H}},88,[89,85,93]);
__d(function(g,r,_i,a,m,_e,d){"use strict";function t(t){return t&&t.__esModule?t:{default:t}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return T}});var n=r(d[0]),e=t(r(d[1])),o=r(d[2]),c=r(d[3]),l=r(d[4]),s=r(d[5]),u=t(r(d[6]));r(d[7]);const i=new WeakMap,f=(0,l.createSheet)();function _(t){return n.styleq.factory({transform(n){const e=i.get(n)??(!0===n.$$css?n:null);return null!=e?(0,s.localizeStyle)(e,t):(0,u.default)(n)}})}const h=_(!1),b=_(!0);function O(t){t.forEach(([t,n])=>{null!=f&&t.forEach(t=>{f.insert(t,n)})})}const y={fallbacks:!0};function p(t){const[n,e]=(0,o.atomic)((0,u.default)(t,y));return O(e),n}function j(t,n){const[e,c]=(0,o.classic)(t,n);return O(c),e}const k=w({x:{position:"absolute",left:0,right:0,top:0,bottom:0}}).x;function w(t){const n=t;return Object.keys(n).forEach(t=>{const e=n[t];if(null!=e&&!0!==e.$$css){let n;const o=t.indexOf("$raw");n=o>-1?j(e,t.slice(0,o)):p(e),i.set(e,n)}}),t}function x(t,n){const e="rtl"===n?.writingDirection,c=e?b(t):h(t);return null!=c[1]&&(c[1]=(0,o.inline)(c[1],e)),c}function E(t,n){return x(t,n)}E.absoluteFill=k,E.create=w,E.compose=function(t,n){return[t,n]},E.firstThatWorks=c.firstThatWorks,E.flatten=function(...t){const n=t.flat(1/0),e={};for(let t=0;t<n.length;t++){const o=n[t];null!=o&&"object"==typeof o&&Object.assign(e,o)}for(const t in e)e[t]=(0,c.getFirstValue)(e[t]);return e},E.getSheet=function(){return{id:f.id,textContent:f.getTextContent()}},E.resolve=x,E.hairlineWidth=1;const S=e.default?window.__REACT_DEVTOOLS_GLOBAL_HOOK__:null;S&&(S.resolveRNStyle=E.flatten);const T=E},89,[90,72,91,94,104,107,92,108]);
__d(function(g,r,_i2,a,m,e,d){'use strict';Object.defineProperty(e,"__esModule",{value:!0}),e.styleq=void 0;var l=new WeakMap;function n(n){var s,u,t;return null!=n&&(s=!0===n.disableCache,u=!0===n.disableMix,t=n.transform),function(){for(var n=[],i='',o=null,f='',v=s?null:l,c=new Array(arguments.length),p=0;p<arguments.length;p++)c[p]=arguments[p];for(;c.length>0;){var y=c.pop();if(null!=y&&!1!==y)if(Array.isArray(y))for(var h=0;h<y.length;h++)c.push(y[h]);else{var b=null!=t?t(y):y;if(null!=b.$$css){var M='';if(null!=v&&v.has(b)){var $=v.get(b);null!=$&&(M=$[0],f=$[2],n.push.apply(n,$[1]),v=$[3])}else{var _=[];for(var j in b){var q=b[j];if("$$css"!==j)'string'==typeof q||null===q?n.includes(j)||(n.push(j),null!=v&&_.push(j),'string'==typeof q&&(M+=M?' '+q:q)):console.error("styleq: ".concat(j," typeof ").concat(String(q)," is not \"string\" or \"null\"."));else{var w=b[j];!0!==w&&(f=f?w+'; '+f:w)}}if(null!=v){var A=new WeakMap;v.set(b,[M,_,f,A]),v=A}}M&&(i=i?M+' '+i:M)}else if(u)null==o&&(o={}),o=Object.assign({},b,o);else{var O=null;for(var k in b){var W=b[k];void 0!==W&&(n.includes(k)||(null!=W&&(null==o&&(o={}),null==O&&(O={}),O[k]=W),n.push(k),v=null))}null!=O&&(o=Object.assign(O,o))}}}return[i,o,f]}}(e.styleq=n()).factory=n},90,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function n(n){return n&&n.__esModule?n:{default:n}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"atomic",{enumerable:!0,get:function(){return F}}),Object.defineProperty(_e,"classic",{enumerable:!0,get:function(){return J}}),Object.defineProperty(_e,"inline",{enumerable:!0,get:function(){return M}});var t=r(d[0]),e=n(t),o=n(r(d[1])),l=r(d[2]),s=n(r(d[3])),c=n(r(d[4])),u=r(d[5]);const f=new Map,b={},p=1,h=3,S={borderColor:2,borderRadius:2,borderStyle:2,borderWidth:2,display:2,flex:2,inset:2,margin:2,overflow:2,overscrollBehavior:2,padding:2,insetBlock:2.1,insetInline:2.1,marginInline:2.1,marginBlock:2.1,paddingInline:2.1,paddingBlock:2.1,borderBlockStartColor:2.2,borderBlockStartStyle:2.2,borderBlockStartWidth:2.2,borderBlockEndColor:2.2,borderBlockEndStyle:2.2,borderBlockEndWidth:2.2,borderInlineStartColor:2.2,borderInlineStartStyle:2.2,borderInlineStartWidth:2.2,borderInlineEndColor:2.2,borderInlineEndStyle:2.2,borderInlineEndWidth:2.2,borderEndStartRadius:2.2,borderEndEndRadius:2.2,borderStartStartRadius:2.2,borderStartEndRadius:2.2,insetBlockEnd:2.2,insetBlockStart:2.2,insetInlineEnd:2.2,insetInlineStart:2.2,marginBlockStart:2.2,marginBlockEnd:2.2,marginInlineStart:2.2,marginInlineEnd:2.2,paddingBlockStart:2.2,paddingBlockEnd:2.2,paddingInlineStart:2.2,paddingInlineEnd:2.2},$="borderTopLeftRadius",y="borderTopRightRadius",E="borderBottomLeftRadius",k="borderBottomRightRadius",I="borderLeftColor",R="borderLeftStyle",j="borderLeftWidth",B="borderRightColor",O="borderRightStyle",P="borderRightWidth",W="right",v="marginLeft",C="marginRight",A="paddingLeft",w="paddingRight",_="left",L={[$]:y,[y]:$,[E]:k,[k]:E,[I]:B,[R]:O,[j]:P,[B]:I,[O]:R,[P]:j,[_]:W,[v]:C,[C]:v,[A]:w,[w]:A,[W]:_},N={borderStartStartRadius:$,borderStartEndRadius:y,borderEndStartRadius:E,borderEndEndRadius:k,borderInlineStartColor:I,borderInlineStartStyle:R,borderInlineStartWidth:j,borderInlineEndColor:B,borderInlineEndStyle:O,borderInlineEndWidth:P,insetInlineEnd:W,insetInlineStart:_,marginInlineStart:v,marginInlineEnd:C,paddingInlineStart:A,paddingInlineEnd:w},T=new Set(["clear","float","textAlign"]),x={},D={};for(const n of[...Object.keys(N),...Object.keys(t.PROPERTIES_STANDARD)]){const e=N[t.PROPERTIES_STANDARD[n]??n];if(null!=e){const t=(0,c.default)(e),o=(0,c.default)(L[e]);[n,(0,c.default)(n)].forEach(n=>{x[n]=t,D[n]=o})}}function V(n,t){const e=t?D:x;return(Array.isArray(n)?n.join(", "):String(n)).split(",").map(n=>{const t=n.trim();return e[t]??t}).join(", ")}function F(n){const t={$$css:!0},e=[];function o(n,t,o){const l=z(o,t),s=t+l,c=f.get(s);let u;if(null!=c)u=c[0],e.push(c[1]);else{u=G("r",n,n!==t?s:l);const c=S[n]||h,b=[K(u,t,o),c];e.push(b),f.set(s,[u,b])}return u}return Object.keys(n).sort().forEach(e=>{const l=n[e];if(null!=l){let n;if(T.has(e)){const t=o(e,e,"left"),s=o(e,e,"right");"start"===l?n=[t,s]:"end"===l&&(n=[s,t])}const s=N[e];if(null!=s){n=[o(e,s,l),o(e,L[s],l)]}if("transitionProperty"===e){const t=V(l,!1),s=V(l,!0);if(t!==s){n=[o(e,e,t),o(e,e,s)]}}null==n?n=o(e,e,l):t.$$css$localize=!0,t[e]=n}}),[t,e]}function J(n,t){const e={$$css:!0},o=[],{animationKeyframes:l,...s}=n,c=G("css",t,JSON.stringify(n)),u=`.${c}`;let f;if(null!=l){const[n,t]=U(l);f=n.join(","),o.push(...t)}const b=q({...s,animationName:f});return o.push(`${u}${b}`),e[c]=c,[e,[[o,p]]]}function M(n,t){const e=n||b,l={},s={};for(const n in e){const o=e[n];let c=n,u=o;if(!Object.prototype.hasOwnProperty.call(e,n)||null==o)continue;T.has(n)&&("start"===o?u=t?"right":"left":"end"===o&&(u=t?"left":"right"));const f=N[n];null!=f&&(c=t?L[f]:f),"transitionProperty"===n&&(u=V(o,t)),l[c]||(s[c]=u),c===n&&(l[c]=!0)}return(0,o.default)(s,!0)}function z(n,t){if((0,l.isFallbackValue)(n))return n.$$fallbacks.map(n=>z(n,t)).join(";");const e=(0,u.normalizeValueWithProperty)(n,t);return"string"!=typeof e?JSON.stringify(e||""):e}function K(n,t,e){const o=[],s=`.${n}`;switch(t){case"animationKeyframes":{const[n,t]=U(e),l=q({animationName:n.join(",")});o.push(`${s}${l}`,...t);break}case"placeholderTextColor":{const n=q({color:e,opacity:1});o.push(`${s}::placeholder${n}`);break}case"pointerEvents":{let n=e;if("auto"===e)n="auto!important";else if("none"===e){n="none!important";const t=q({pointerEvents:"none"});o.push(`${s}>* ${t}`)}else if("box-none"===e){n="none!important";const t=q({pointerEvents:"auto"});o.push(`${s}>* ${t}`)}else if("box-only"===e){n="auto!important";const t=q({pointerEvents:"none"});o.push(`${s}>* ${t}`)}const t=q({pointerEvents:n});o.push(`${s}${t}`);break}case"scrollbarWidth":{"none"===(0,l.getFirstValue)(e)&&o.push(`${s}::-webkit-scrollbar{display:none}`);const n=q({scrollbarWidth:e});o.push(`${s}${n}`);break}default:{const n=q({[t]:e});o.push(`${s}${n}`);break}}return o}function q(n){const t=(0,o.default)(n);return`{${Object.keys(t).map(n=>{const e=t[n],o=(0,c.default)(n);return(0,l.isFallbackValue)(e)?(0,l.getDeclarationValues)(e.$$fallbacks).map(n=>`${o}:${n}`).join(";"):`${o}:${e}`}).sort().join(";")};}`}function G(n,t,e){return`${n}-${(0,s.default)(t+e)}`}const H={fallbacks:!0};function Q(n){const t=G("r","animation",JSON.stringify(n));return[t,[`@keyframes ${t}${"{"+Object.entries(n).map(([n,t])=>`${n}${q((0,e.default)(t,H))}`).join("")+"}"}`]]}function U(n){if("number"==typeof n)throw new Error("Invalid CSS keyframes type: "+typeof n);const t=[],e=[];return(Array.isArray(n)?n:[n]).forEach(n=>{if("string"==typeof n)t.push(n);else{const[o,l]=Q(n);t.push(o),e.push(...l)}}),[t,e]}},91,[92,101,94,103,102,100]);
__d(function(g,r,i,_a,m,_e,d){"use strict";function t(t){return t&&t.__esModule?t:{default:t}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"PROPERTIES_STANDARD",{enumerable:!0,get:function(){return j}}),Object.defineProperty(_e,"createBoxShadowValue",{enumerable:!0,get:function(){return f}}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return E}}),Object.defineProperty(_e,"preprocess",{enumerable:!0,get:function(){return E}});var e=t(r(d[0])),n=r(d[1]),a=t(r(d[2])),s=r(d[3]),o=t(s);const l={},u={height:0,width:0},f=t=>{const e=(0,n.getFirstValue)(t.shadowColor),s=(0,n.getFirstValue)(t.shadowOffset),l=(0,n.getFirstValue)(t.shadowOpacity),f=(0,n.getFirstValue)(t.shadowRadius),{height:c,width:p}=s||u,y=(0,o.default)(p),h=(0,o.default)(c),b=(0,o.default)(f||0),$=(0,a.default)(e||"black",l);if(null!=$&&null!=y&&null!=h&&null!=b)return`${y} ${h} ${b} ${$}`},c=t=>{const e=(0,n.getFirstValue)(t.textShadowColor),s=(0,n.getFirstValue)(t.textShadowOffset),l=(0,n.getFirstValue)(t.textShadowRadius),{height:f,width:c}=s||u,p=l||0,y=(0,o.default)(c),h=(0,o.default)(f),b=(0,o.default)(p),$=(0,a.default)(e);if($&&(0!==f||0!==c||0!==p)&&null!=y&&null!=h&&null!=b)return`${y} ${h} ${b} ${$}`},p=t=>{if("string"==typeof t)return t;const e=(0,o.default)(t.offsetX)||0,n=(0,o.default)(t.offsetY)||0,s=(0,o.default)(t.blurRadius)||0,l=(0,o.default)(t.spreadDistance)||0,u=(0,a.default)(t.color)||"black";return`${t.inset?"inset ":""}${e} ${n} ${s} ${l} ${u}`},y=t=>Object.entries(t).map(([t,e])=>`${t} ${(0,o.default)(e)}`).join(" "),h=({x:t,y:e})=>`${t} ${e}`,b=({x:t,y:e})=>`${(0,o.default)(t)} ${(0,o.default)(e)}`,$=({x:t,y:e})=>{if("number"==typeof t&&"number"==typeof e)return`${Math.max(t,e)}px`;const n="number"==typeof t?`${t}px`:t,a="number"==typeof e?`${e}px`:e;return n.includes("%")||a.includes("%")?void 0:n===a?n:`max(${n}, ${a})`},S=({color:t,positions:n})=>(0,e.default)([null!=t?(0,a.default)(t)??t:null,...n??[]]," "),w=t=>{const n=[];if("linear-gradient"===t.type){const{direction:e}=t;null!=e&&n.push(e)}else{const{shape:e,size:a,position:s}=t,o="string"==typeof a?a:"circle"===e?$(a):b(a),l=null!=o?`${e} ${o}`:e;n.push(`${l} at ${y(s)}`)}return n.push(...t.colorStops.map(S)),`${t.type}(${(0,e.default)(n,", ")})`},x=t=>{if("blur"in t)return`blur(${(0,o.default)(t.blur)})`;if("dropShadow"in t){const{dropShadow:e}=t;if("string"==typeof e)return`drop-shadow(${e})`;const{offsetX:n,offsetY:s,standardDeviation:l,color:u}=e,f=[(0,o.default)(n),(0,o.default)(s)];return null!=l&&f.push((0,o.default)(l)),null!=u&&f.push((0,a.default)(u)??u),`drop-shadow(${f.join(" ")})`}if("hueRotate"in t){const{hueRotate:e}=t;return`hue-rotate(${"number"==typeof e?`${e}deg`:e})`}const e=Object.entries(t)[0];if(null==e)return"";const[n,s]=e;return`${n}(${s})`},A=t=>{const e=Object.keys(t)[0];if(null==e)return"";const n=t[e];if("matrix"!==e&&"matrix3d"!==e||"object"!=typeof n){return`${e}(${(0,s.normalizeValueWithProperty)(n,e)})`}return`${e}(${n.join(",")})`},O={"stylistic-one":"'ss01'","stylistic-two":"'ss02'","stylistic-three":"'ss03'","stylistic-four":"'ss04'","stylistic-five":"'ss05'","stylistic-six":"'ss06'","stylistic-seven":"'ss07'","stylistic-eight":"'ss08'","stylistic-nine":"'ss09'","stylistic-ten":"'ss10'","stylistic-eleven":"'ss11'","stylistic-twelve":"'ss12'","stylistic-thirteen":"'ss13'","stylistic-fourteen":"'ss14'","stylistic-fifteen":"'ss15'","stylistic-sixteen":"'ss16'","stylistic-seventeen":"'ss17'","stylistic-eighteen":"'ss18'","stylistic-nineteen":"'ss19'","stylistic-twenty":"'ss20'"},R=t=>null!=t&&"normal"!==t,k=(t,e)=>R(t)&&R(e)?`${String(t)}, ${String(e)}`:R(e)||void 0===t?e:t,j={borderBottomEndRadius:"borderEndEndRadius",borderBottomStartRadius:"borderEndStartRadius",borderTopEndRadius:"borderStartEndRadius",borderTopStartRadius:"borderStartStartRadius",borderEndColor:"borderInlineEndColor",borderEndWidth:"borderInlineEndWidth",borderStartColor:"borderInlineStartColor",borderStartWidth:"borderInlineStartWidth",end:"insetInlineEnd",marginEnd:"marginInlineEnd",marginHorizontal:"marginInline",marginStart:"marginInlineStart",marginVertical:"marginBlock",paddingEnd:"paddingInlineEnd",paddingHorizontal:"paddingInline",paddingStart:"paddingInlineStart",paddingVertical:"paddingBlock",start:"insetInlineStart"},F=new Set(["animationKeyframes","fontFeatureSettings","fontVariant","pointerEvents","transitionProperty"]),V=new Set(["elevation","overlayColor","resizeMode","shadowColor","shadowOffset","shadowOpacity","shadowRadius","textShadowColor","textShadowOffset","textShadowRadius","tintColor"]),E=(t,a)=>{const s=t||l,u={};for(const t in s){if(V.has(t))continue;const l=s[t],f=j[t]||t;let c=(0,n.getFirstValue)(l);if(Object.prototype.hasOwnProperty.call(s,t)&&(f===t||null==s[f]))if(!0!==a?.fallbacks||!(0,n.isFallbackValue)(l)||F.has(f))if("aspectRatio"===f&&"number"==typeof c)u[f]=c.toString();else if("backgroundImage"===f)Array.isArray(c)&&(c=c.map(w).join(", ")),u.backgroundImage=c;else if("backgroundPosition"===f)Array.isArray(c)&&(c=c.map(y).join(", ")),u.backgroundPosition=c;else if("backgroundRepeat"===f)Array.isArray(c)&&(c=c.map(h).join(", ")),u.backgroundRepeat=c;else if("backgroundSize"===f)Array.isArray(c)&&(c=c.map(b).join(", ")),u.backgroundSize=c;else if("boxShadow"===f)Array.isArray(c)&&(c=c.map(p).join(", ")),u.boxShadow=c;else if("filter"===f)Array.isArray(c)&&(c=(0,e.default)(c.map(x)," ")),u.filter=c;else if("fontFeatureSettings"===f)u.fontFeatureSettings=k(c,u.fontFeatureSettings);else if("fontVariant"===f){if(null==c){u.fontVariant=c,void 0!==c&&(u.fontFeatureSettings=k(u.fontFeatureSettings,null));continue}const t="string"==typeof c?c.split(" "):c,e=[],n=[];t.forEach(t=>{const a=O[t];null!=a?n.push(a):t&&e.push(t)}),u.fontVariant=e.length>0?e.join(" "):"normal",u.fontFeatureSettings=k(u.fontFeatureSettings,n.length>0?n.join(", "):"normal")}else"textAlignVertical"===f?null==s.verticalAlign&&(u.verticalAlign="center"===c?"middle":c):"transform"===f?(Array.isArray(c)&&(c=(0,e.default)(c.map(A)," ")),u.transform=c):"transformOrigin"===f?(Array.isArray(c)&&(c=(0,e.default)(c.map(o.default)," ")),u.transformOrigin=c):"transitionProperty"===f?(Array.isArray(c)&&(c=(0,e.default)(c,", ")),u.transitionProperty=c):u[f]=c;else Object.assign(u,(0,n.resolveFallbacks)(s,t,E))}if(null!=s.shadowColor||null!=s.shadowOffset||null!=s.shadowOpacity||null!=s.shadowRadius){const t=f(s);if(null!=t){const{boxShadow:e}=u;(0,n.isFallbackValue)(e)?u.boxShadow={$$fallbacks:e.$$fallbacks.map(e=>`${e}, ${t}`)}:u.boxShadow=e?`${e}, ${t}`:t}}if(null!=s.textShadowColor||null!=s.textShadowOffset||null!=s.textShadowRadius){const t=c(s);if(null!=t){const{textShadow:e}=u;(0,n.isFallbackValue)(e)?u.textShadow={$$fallbacks:e.$$fallbacks.map(e=>`${e}, ${t}`)}:u.textShadow=e?`${e}, ${t}`:t}}return u}},92,[93,94,95,100]);
__d(function(g,r,i,a,m,e,d){"use strict";function t(t,n){let u="";for(const o of t)null!=o&&""!==o&&(u=""===u?o:u+n+o);return u}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}})},93,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"firstThatWorks",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"getDeclarationValues",{enumerable:!0,get:function(){return s}}),Object.defineProperty(e,"getFirstValue",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"isFallbackValue",{enumerable:!0,get:function(){return o}}),Object.defineProperty(e,"resolveFallbacks",{enumerable:!0,get:function(){return l}});const n=/^var\(\s*--[^,()]+\)$/;function t(...n){return{$$fallbacks:n}}function o(n){return"object"==typeof n&&null!=n&&Array.isArray(n.$$fallbacks)}function c(n){return o(n)?n.$$fallbacks[0]:n}function u(n){const t=[];for(const c of n){const n=o(c)?c.$$fallbacks:[c];for(const o of n)null==o||t.includes(o)||t.push(o)}return t.length>1?{$$fallbacks:t}:t[0]}function l(n,t,o){const c={};for(const l of n[t].$$fallbacks){const s=o({[t]:l});for(const o in s)if(o===t||null==n[o]){const n=u([c[o],s[o]]);null!=n&&(c[o]=n)}}return c}function s(t){const o=[],c=[];for(const u of t){const t=String(u);if(n.test(t))c.push(t);else{if(c.length>0){c.push(t);break}o.push(t)}}return c.length>0&&o.push(c.reduceRight((n,t)=>`${t.slice(0,-1)}, ${n})`)),o.reverse()}},94,[]);
__d(function(_g,_r,i,_a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return u}});var t=e(_r(d[0])),r=e(_r(d[1])),n=_r(d[2]);const u=(e,u=1)=>{if(null==e)return;let l;if("string"==typeof e&&(0,r.default)(e)){if(!e.startsWith("var(--rnw-"))return e;l=e}else{const r=(0,t.default)(e);if(null!=r){return`rgba(${r>>16&255},${r>>8&255},${255&r},${((r>>24&255)/255*u).toFixed(2)})`}"string"==typeof e&&(l=(0,n.getSystemColor)(e))}return null!=l?l:void 0}},95,[96,98,99]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return n}});var e,t=r(d[0]),u=(e=t)&&e.__esModule?e:{default:e};const n=e=>{if(null==e)return e;let t=(0,u.default)(e);return null!=t?(t=(t<<24|t>>>8)>>>0,t):void 0}},96,[97]);
__d(function(_g,_r,i,a,m,e,d){'use strict';const r=new Map;function n(r){const n=y();let t;if(t=n.hex6.exec(r))return parseInt(t[1]+'ff',16)>>>0;const c=F(r);return null!=c?c:(t=n.rgba.exec(r)||n.rgb.exec(r))?void 0!==t[9]?(k(t[9])<<24|k(t[10])<<16|k(t[11])<<8|x(t[12]))>>>0:void 0!==t[5]?(k(t[5])<<24|k(t[6])<<16|k(t[7])<<8|x(t[8]))>>>0:(k(t[2])<<24|k(t[3])<<16|k(t[4])<<8|255)>>>0:(t=n.hex3.exec(r))?parseInt(t[1]+t[1]+t[2]+t[2]+t[3]+t[3]+'ff',16)>>>0:(t=n.hex8.exec(r))?parseInt(t[1],16)>>>0:(t=n.hex4.exec(r))?parseInt(t[1]+t[1]+t[2]+t[2]+t[3]+t[3]+t[4]+t[4],16)>>>0:(t=n.hsla.exec(r)||n.hsl.exec(r))?void 0!==t[9]?(s(w(t[9]),v(t[10]),v(t[11]))|x(t[12]))>>>0:void 0!==t[5]?(s(w(t[5]),v(t[6]),v(t[7]))|x(t[8]))>>>0:(255|s(w(t[2]),v(t[3]),v(t[4])))>>>0:(t=n.hwb.exec(r))?void 0!==t[5]?(u(w(t[5]),v(t[6]),v(t[7]))|x(t[8]))>>>0:(255|u(w(t[2]),v(t[3]),v(t[4])))>>>0:null}function t(r,n,t){return t<0&&(t+=1),t>1&&(t-=1),t<.16666666666666666?r+6*(n-r)*t:t<.5?n:t<.6666666666666666?r+(n-r)*(.6666666666666666-t)*6:r}function s(r,n,s){const u=s<.5?s*(1+n):s+n-s*n,c=2*s-u,l=t(c,u,r+.3333333333333333),o=t(c,u,r),g=t(c,u,r-.3333333333333333);return Math.round(255*l)<<24|Math.round(255*o)<<16|Math.round(255*g)<<8}function u(r,n,s){if(n+s>=1){const r=Math.round(255*n/(n+s));return r<<24|r<<16|r<<8}const u=t(0,1,r+.3333333333333333)*(1-n-s)+n,c=t(0,1,r)*(1-n-s)+n,l=t(0,1,r-.3333333333333333)*(1-n-s)+n;return Math.round(255*u)<<24|Math.round(255*c)<<16|Math.round(255*l)<<8}const c='[-+]?\\d*\\.?\\d+',l="[-+]?\\d*\\.?\\d+%",o="[-+]?\\d*\\.?\\d+%?";function g(...r){return'\\(\\s*('+r.join(')\\s*,?\\s*(')+')\\s*\\)'}function h(...r){return'\\(\\s*('+r.join(')\\s*(')+')\\s*\\)'}function f(...r){return'\\(\\s*('+r.slice(0,r.length-1).join(')\\s*,?\\s*(')+')\\s*/\\s*('+r[r.length-1]+')\\s*\\)'}function b(...r){return'\\(\\s*('+r.join(')\\s*,\\s*(')+')\\s*\\)'}let p;function y(){if(void 0===p){const r=g(c,c,c)+'|'+b(c,c,c,o)+'|'+f(c,c,c,o),n=g(c,l,l)+'|'+b(c,l,l,o)+'|'+f(c,l,l,o);p={rgb:new RegExp('^rgb('+r+')$'),rgba:new RegExp('^rgba('+r+')$'),hsl:new RegExp('^hsl('+n+')$'),hsla:new RegExp('^hsla('+n+')$'),hwb:new RegExp('^hwb('+h(c,l,l)+'|'+f(c,l,l,o)+')$'),hex3:/^#([0-9a-fA-F]{1})([0-9a-fA-F]{1})([0-9a-fA-F]{1})$/,hex4:/^#([0-9a-fA-F]{1})([0-9a-fA-F]{1})([0-9a-fA-F]{1})([0-9a-fA-F]{1})$/,hex6:/^#([0-9a-fA-F]{6})$/,hex8:/^#([0-9a-fA-F]{8})$/}}return p}function k(r){const n=parseInt(r,10);return n<0?0:n>255?255:n}function w(r){return(parseFloat(r)%360+360)%360/360}function x(r){const n=r.endsWith('%')?parseFloat(r)/100:parseFloat(r);return n<0?0:n>1?255:Math.round(255*n)}function v(r){const n=parseFloat(r);return n<0?0:n>100?1:n/100}function F(r){switch(r){case'transparent':return 0;case'aliceblue':return 4042850303;case'antiquewhite':return 4209760255;case'aqua':case'cyan':return 16777215;case'aquamarine':return 2147472639;case'azure':return 4043309055;case'beige':return 4126530815;case'bisque':return 4293182719;case'black':return 255;case'blanchedalmond':return 4293643775;case'blue':return 65535;case'blueviolet':return 2318131967;case'brown':return 2771004159;case'burlywood':return 3736635391;case'burntsienna':return 3934150143;case'cadetblue':return 1604231423;case'chartreuse':return 2147418367;case'chocolate':return 3530104575;case'coral':return 4286533887;case'cornflowerblue':return 1687547391;case'cornsilk':return 4294499583;case'crimson':return 3692313855;case'darkblue':return 35839;case'darkcyan':return 9145343;case'darkgoldenrod':return 3095792639;case'darkgray':case'darkgrey':return 2846468607;case'darkgreen':return 6553855;case'darkkhaki':return 3182914559;case'darkmagenta':return 2332068863;case'darkolivegreen':return 1433087999;case'darkorange':return 4287365375;case'darkorchid':return 2570243327;case'darkred':return 2332033279;case'darksalmon':return 3918953215;case'darkseagreen':return 2411499519;case'darkslateblue':return 1211993087;case'darkslategray':case'darkslategrey':return 793726975;case'darkturquoise':return 13554175;case'darkviolet':return 2483082239;case'deeppink':return 4279538687;case'deepskyblue':return 12582911;case'dimgray':case'dimgrey':return 1768516095;case'dodgerblue':return 512819199;case'firebrick':return 2988581631;case'floralwhite':return 4294635775;case'forestgreen':return 579543807;case'fuchsia':case'magenta':return 4278255615;case'gainsboro':return 3705462015;case'ghostwhite':return 4177068031;case'gold':return 4292280575;case'goldenrod':return 3668254975;case'gray':case'grey':return 2155905279;case'green':return 8388863;case'greenyellow':return 2919182335;case'honeydew':return 4043305215;case'hotpink':return 4285117695;case'indianred':return 3445382399;case'indigo':return 1258324735;case'ivory':return 4294963455;case'khaki':return 4041641215;case'lavender':return 3873897215;case'lavenderblush':return 4293981695;case'lawngreen':return 2096890111;case'lemonchiffon':return 4294626815;case'lightblue':return 2916673279;case'lightcoral':return 4034953471;case'lightcyan':return 3774873599;case'lightgoldenrodyellow':return 4210742015;case'lightgray':case'lightgrey':return 3553874943;case'lightgreen':return 2431553791;case'lightpink':return 4290167295;case'lightsalmon':return 4288707327;case'lightseagreen':return 548580095;case'lightskyblue':return 2278488831;case'lightslategray':case'lightslategrey':return 2005441023;case'lightsteelblue':return 2965692159;case'lightyellow':return 4294959359;case'lime':return 16711935;case'limegreen':return 852308735;case'linen':return 4210091775;case'maroon':return 2147483903;case'mediumaquamarine':return 1724754687;case'mediumblue':return 52735;case'mediumorchid':return 3126187007;case'mediumpurple':return 2473647103;case'mediumseagreen':return 1018393087;case'mediumslateblue':return 2070474495;case'mediumspringgreen':return 16423679;case'mediumturquoise':return 1221709055;case'mediumvioletred':return 3340076543;case'midnightblue':return 421097727;case'mintcream':return 4127193855;case'mistyrose':return 4293190143;case'moccasin':return 4293178879;case'navajowhite':return 4292783615;case'navy':return 33023;case'oldlace':return 4260751103;case'olive':return 2155872511;case'olivedrab':return 1804477439;case'orange':return 4289003775;case'orangered':return 4282712319;case'orchid':return 3664828159;case'palegoldenrod':return 4008225535;case'palegreen':return 2566625535;case'paleturquoise':return 2951671551;case'palevioletred':return 3681588223;case'papayawhip':return 4293907967;case'peachpuff':return 4292524543;case'peru':return 3448061951;case'pink':return 4290825215;case'plum':return 3718307327;case'powderblue':return 2967529215;case'purple':return 2147516671;case'rebeccapurple':return 1714657791;case'red':return 4278190335;case'rosybrown':return 3163525119;case'royalblue':return 1097458175;case'saddlebrown':return 2336560127;case'salmon':return 4202722047;case'sandybrown':return 4104413439;case'seagreen':return 780883967;case'seashell':return 4294307583;case'sienna':return 2689740287;case'silver':return 3233857791;case'skyblue':return 2278484991;case'slateblue':return 1784335871;case'slategray':case'slategrey':return 1887473919;case'snow':return 4294638335;case'springgreen':return 16744447;case'steelblue':return 1182971135;case'tan':return 3535047935;case'teal':return 8421631;case'thistle':return 3636451583;case'tomato':return 4284696575;case'turquoise':return 1088475391;case'violet':return 4001558271;case'wheat':return 4125012991;case'white':return 4294967295;case'whitesmoke':return 4126537215;case'yellow':return 4294902015;case'yellowgreen':return 2597139199}return null}m.exports=function(t){if('number'==typeof t)return t>>>0===t&&t>=0&&t<=4294967295?t:null;if('string'!=typeof t)return null;if(r.has(t)){const n=r.get(t);return r.delete(t),r.set(t,n),n}const s=n(t);return r.size>=1024&&r.delete(r.keys().next().value),r.set(t,s),s}},97,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}});const t=t=>"currentcolor"===t||"currentColor"===t||"inherit"===t||0===t.indexOf("var(")},98,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"getSystemColor",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"systemColorRules",{enumerable:!0,get:function(){return o}});const t=new Set(["activetext","buttonface","buttontext","canvas","canvastext","field","fieldtext","graytext","highlight","highlighttext","linktext","visitedtext"]),n=new Set(["accentcolor","accentcolortext","buttonborder","mark","marktext","selecteditem","selecteditemtext"]),o=Array.from(n,t=>`@supports (color:${t}){:host,:root{--rnw-${t}:${t};}}`);function c(o,c){const l=o.toLowerCase();return t.has(l)?o:n.has(l)?null==c?`var(--rnw-${l})`:`var(--rnw-${l}, ${c})`:null}},99,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return u}}),Object.defineProperty(_e,"normalizeValueWithProperty",{enumerable:!0,get:function(){return l}});var o=e(r(d[0])),t=e(r(d[1]));const n=new Set(["backgroundColor","borderBottomColor","borderColor","borderLeftColor","borderRightColor","borderTopColor","color","shadowColor","textDecorationColor","textEmphasisColor","textShadowColor"]);function u(e){return"number"==typeof e?`${e}px`:e}function l(e,u){return"number"!=typeof e||(0,o.default)(u)?"number"!=typeof e&&"string"!=typeof e||!n.has(u)?e:(0,t.default)(e):`${e}px`}},100,[70,95]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return W}});var o,e=r(d[0]),t=r(d[1]),n=(o=t)&&o.__esModule?o:{default:o},l=r(d[2]);const s={},b="-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif",p={borderColor:["borderTopColor","borderRightColor","borderBottomColor","borderLeftColor"],borderBlockColor:["borderTopColor","borderBottomColor"],borderInlineColor:["borderRightColor","borderLeftColor"],borderRadius:["borderTopLeftRadius","borderTopRightRadius","borderBottomRightRadius","borderBottomLeftRadius"],borderStyle:["borderTopStyle","borderRightStyle","borderBottomStyle","borderLeftStyle"],borderBlockStyle:["borderTopStyle","borderBottomStyle"],borderInlineStyle:["borderRightStyle","borderLeftStyle"],borderWidth:["borderTopWidth","borderRightWidth","borderBottomWidth","borderLeftWidth"],borderBlockWidth:["borderTopWidth","borderBottomWidth"],borderInlineWidth:["borderRightWidth","borderLeftWidth"],insetBlock:["top","bottom"],insetInline:["left","right"],marginBlock:["marginTop","marginBottom"],marginInline:["marginRight","marginLeft"],paddingBlock:["paddingTop","paddingBottom"],paddingInline:["paddingRight","paddingLeft"],overflow:["overflowX","overflowY"],overscrollBehavior:["overscrollBehaviorX","overscrollBehaviorY"],borderBlockStartColor:["borderTopColor"],borderBlockStartStyle:["borderTopStyle"],borderBlockStartWidth:["borderTopWidth"],borderBlockEndColor:["borderBottomColor"],borderBlockEndStyle:["borderBottomStyle"],borderBlockEndWidth:["borderBottomWidth"],borderEndStartRadius:["borderBottomLeftRadius"],borderEndEndRadius:["borderBottomRightRadius"],borderStartStartRadius:["borderTopLeftRadius"],borderStartEndRadius:["borderTopRightRadius"],insetBlockEnd:["bottom"],insetBlockStart:["top"],marginBlockStart:["marginTop"],marginBlockEnd:["marginBottom"],paddingBlockStart:["paddingTop"],paddingBlockEnd:["paddingBottom"]},c=Object.fromEntries(["appearance","backdropFilter","backfaceVisibility","boxDecorationBreak","hyphenateCharacter","hyphens","initialLetter","lineClamp","mask","maskClip","maskImage","maskOrigin","maskPosition","maskRepeat","maskSize","printColorAdjust","rubyPosition","textEmphasis","textEmphasisColor","textEmphasisPosition","textEmphasisStyle","textSizeAdjust","userSelect"].map(o=>[o,"Webkit"+o.charAt(0).toUpperCase()+o.substring(1)])),f=Object.keys(c).map(n.default).join("|"),h=new RegExp(`(?:^|[\\s,])(?:${f})(?=[\\s,]|$)`),u=new RegExp(`(^|\\s)(${f})(?=\\s|$)`,"g"),k=new Set(["height","width","minHeight","minWidth","maxHeight","maxWidth","columnWidth"]),B=new Set(["fill-available","contain-floats"]),S=/(cross-fade|image-set)\(/g,y=/,(?![^()]*(?:\([^()]*\))?\))/g,R=o=>h.test(o)?o.split(y).map(o=>{const e=o.replace(u,"$1-webkit-$2");return e!==o?`${e},${o}`:o}).join(","):o,C=(o,t)=>{if("string"!=typeof t||t.indexOf("-webkit-")>-1)return t;const n=t.replace(S,"-webkit-$1(");return n!==t?(0,e.firstThatWorks)(t,n):k.has(o)&&B.has(t)?(0,e.firstThatWorks)(t,"-webkit-"+t):"transition"===o||"transitionProperty"===o?R(t):t},W=(o,t)=>{if(!o)return s;const n={};for(const s in o){const f=o[s];if(null!=f)if((0,e.isFallbackValue)(f))Object.assign(n,(0,e.resolveFallbacks)(o,s,W));else if("backgroundClip"===s)n.backgroundClip=f,"text"===f&&(n.WebkitBackgroundClip=f);else if("flex"===s)-1===f?(n.flexGrow=0,n.flexShrink=1,n.flexBasis="auto"):n.flex=f;else if("font"===s)n[s]="string"==typeof f?f.replace("System",b):f;else if("fontFamily"===s)if("string"==typeof f&&f.indexOf("System")>-1){const o=f.split(/,\s*/);o[o.indexOf("System")]=b,n[s]=o.join(",")}else n[s]="monospace"===f?"monospace,monospace":f;else if("writingDirection"===s)n.direction=f;else{const e=(0,l.normalizeValueWithProperty)(o[s],s),b=p[s];if(t&&"inset"===s)null==o.insetInline&&(n.left=e,n.right=e),null==o.insetBlock&&(n.top=e,n.bottom=e);else if(t&&"margin"===s)null==o.marginInline&&(n.marginLeft=e,n.marginRight=e),null==o.marginBlock&&(n.marginTop=e,n.marginBottom=e);else if(t&&"padding"===s)null==o.paddingInline&&(n.paddingLeft=e,n.paddingRight=e),null==o.paddingBlock&&(n.paddingTop=e,n.paddingBottom=e);else if(b)b.forEach(t=>{null==o[t]&&(n[t]=e)});else if(t)n[s]=e;else{const o=c[s],t=C(s,e);n[s]=t,null!=o&&(n[o]=t),"printColorAdjust"===s&&(n.colorAdjust=t)}}}return n}},101,[94,102,100]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return o}});const t=/[A-Z]/g,n=new Map;function u(t){return"-"+t.toLowerCase()}function o(o){const c=n.get(o);if(null!=c)return c;const f=o.replace(t,u);return n.set(o,f),f}},102,[]);
__d(function(g,r,_i,a,m,e,d){"use strict";function t(t,c){for(var o,n=t.length,u=c^n,h=0;n>=4;)o=1540483477*(65535&(o=255&t.charCodeAt(h)|(255&t.charCodeAt(++h))<<8|(255&t.charCodeAt(++h))<<16|(255&t.charCodeAt(++h))<<24))+((1540483477*(o>>>16)&65535)<<16),u=1540483477*(65535&u)+((1540483477*(u>>>16)&65535)<<16)^(o=1540483477*(65535&(o^=o>>>24))+((1540483477*(o>>>16)&65535)<<16)),n-=4,++h;switch(n){case 3:u^=(255&t.charCodeAt(h+2))<<16;case 2:u^=(255&t.charCodeAt(h+1))<<8;case 1:u=1540483477*(65535&(u^=255&t.charCodeAt(h)))+((1540483477*(u>>>16)&65535)<<16)}return u=1540483477*(65535&(u^=u>>>13))+((1540483477*(u>>>16)&65535)<<16),(u^=u>>>15)>>>0}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return c}});const c=c=>t(c,1).toString(36)},103,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"createSheet",{enumerable:!0,get:function(){return h}});var t=e(r(d[0])),n=r(d[1]),u=e(r(d[2])),l=e(r(d[3]));const o="react-native-stylesheet",s=new WeakMap,c=[],f=["html{-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:rgba(0,0,0,0);}","body{margin:0;}","button::-moz-focus-inner,input::-moz-focus-inner{border:0;padding:0;}","input::-webkit-search-cancel-button,input::-webkit-search-decoration,input::-webkit-search-results-button,input::-webkit-search-results-decoration{display:none;}",...n.systemColorRules];function h(e,n=o){let h;if(t.default){const t=null!=e?e.getRootNode():document;if(0===c.length)h=(0,l.default)((0,u.default)(n)),f.forEach(e=>{h.insert(e,0)}),s.set(t,c.length),c.push(h);else{const e=s.get(t),o=null!=e?c[e]:null;if(null==o){const e=c[0],o=null!=e?e.getTextContent():"";h=(0,l.default)((0,u.default)(n,t,o)),s.set(t,c.length),c.push(h)}else h=o}}else{const e=c[0];null==e?(h=(0,l.default)((0,u.default)(n)),f.forEach(e=>{h.insert(e,0)}),c.push(h)):h=e}return{getTextContent(){return h.getTextContent()},id:n,insert(e,t){c.forEach(n=>{n.insert(e,t)})}}}},104,[72,99,105,106]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return o}});var e,t=r(d[0]),n=(e=t)&&e.__esModule?e:{default:e};function o(e,t,o){if(n.default){const n=t??document;let u=n.querySelector(`style#${e}`);if(null==u)if(u=document.createElement("style"),u.setAttribute("id",e),"string"==typeof o&&u.appendChild(document.createTextNode(o)),n instanceof ShadowRoot)n.insertBefore(u,n.firstChild);else{const e=n.head;e&&e.insertBefore(u,e.firstChild)}return u.sheet}return null}},105,[72]);
__d(function(g,r,_i,_a,m,e,d){"use strict";function t(t){const l={},o={};if(null!=t){let n;Array.from(t.cssRules).forEach((t,u)=>{const c=t.cssText;if(c.indexOf("stylesheet-group")>-1)n=s(t),l[n]={start:u,rules:[c]};else if(null!=n){const t=i(c);null!=t&&(o[t]=!0,l[n]?.rules.push(c))}})}function c(t,n,s){const o=u(l),c=o.indexOf(n)+1,i=o[c],a=(null!=i?l[i]?.start:null)??t.cssRules.length,p=f(t,s,a);if(p){const t=l[n];null!=t&&null==t.start&&(t.start=a);for(let t=c;t<o.length;t+=1){const n=o[t],s=null!=n?l[n]:null;if(null!=s){const t=s.start||0;s.start=t+1}}}return p}return{getTextContent(){return u(l).map(t=>{const n=l[t]?.rules??[],s=n.shift();return n.sort(),null!=s&&n.unshift(s),n.join("\n")}).join("\n")},insert(s,u){if(null==l[u]){const s=n(u);l[u]={start:null,rules:[s]},null!=t&&c(t,u,s)}const f=i(s);if(null!=f&&null==o[f]&&(o[f]=!0,l[u].rules.push(s),null!=t)){c(t,u,s)||l[u].rules.pop()}}}}function n(t){return`[stylesheet-group="${t}"]{}`}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}});const l=/["']/g;function s(t){return Number(t.selectorText.split(l)[1])}function u(t){return Object.keys(t).map(Number).sort((t,n)=>t>n?1:-1)}const o=/\s*([,])\s*/g,c=/\s+/g;function i(t){const n=(t.split("{")[0]??"").trim();return""===n?null:n.startsWith("@supports")?n.replace(c,""):n.replace(o,"$1")}function f(t,n,l){try{return t.insertRule(n,l),!0}catch{return!1}}},106,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"localizeStyle",{enumerable:!0,get:function(){return l}});const t=new WeakMap,n="$$css$localize";function c(t,c){const l={};for(const[o,u]of Object.entries(t))o!==n&&(Array.isArray(u)?l[o]=c?u[1]:u[0]:l[o]=u);return l}function l(l,o){if(null!=l[n]){const n=o?1:0;let u=t.get(l);if(null!=u){let s=u[n];return null==s&&(s=c(l,o),u[n]=s,t.set(l,u)),s}const s=c(l,o);return u=new Array(2),u[n]=s,t.set(l,u),s}return l}},107,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"validate",{enumerable:!0,get:function(){return f}});var e,n=r(d[0]),o=(e=n)&&e.__esModule?e:{default:e},t=r(d[1]);const l=new Set(["background","borderBottom","borderLeft","borderRight","borderTop","font","grid","outline","textDecoration"]),s=new Set(["borderColor","borderRadius","borderStyle","borderWidth","flex","inset","insetBlock","insetInline","margin","marginBlock","marginHorizontal","marginInline","marginVertical","overflow","overscrollBehavior","padding","paddingBlock","paddingHorizontal","paddingInline","paddingVertical"]);function u(e,n){return"animation"===e||"animationName"===e?"Did you mean \"animationKeyframes\"?":"direction"===e?"Did you mean \"writingDirection\"?":l.has(e)?"Please use long-form properties.":s.has(e)&&"string"==typeof n&&(0,o.default)(n).nodes.length>1?`Value is "${n}" but only single values are supported.`:void 0}function c(e,n){if(null===n)return!0;if((0,t.isFallbackValue)(n))return n.$$fallbacks.every(n=>c(e,n));if("string"==typeof n&&n.includes("!important"))return console.error(`Invalid style declaration "${e}:${n}". Values cannot include "!important"`),!1;const o=u(e,n);return null==o||(console.error(`Invalid style property of "${e}". ${o}`),!1)}function f(e){for(const n in e){const o=n.trim();c(o,e[o])||delete e[n]}}},108,[109,94]);
__d(function(g,r,i,a,m,e,d){var t=r(d[0]),n=r(d[1]),o=r(d[2]);function s(n){return this instanceof s?(this.nodes=t(n),this):new s(n)}s.prototype.toString=function(){return Array.isArray(this.nodes)?o(this.nodes):""},s.prototype.walk=function(t,o){return n(this.nodes,t,o),this},s.unit=r(d[3]),s.walk=n,s.stringify=o,m.exports=s},109,[110,111,112,113]);
__d(function(g,r,i,a,m,e,d){var o="(".charCodeAt(0),n=")".charCodeAt(0),c="'".charCodeAt(0),t='"'.charCodeAt(0),s="\\".charCodeAt(0),u="/".charCodeAt(0),l=",".charCodeAt(0),h=":".charCodeAt(0),f="*".charCodeAt(0),p="u".charCodeAt(0),x="U".charCodeAt(0),A="+".charCodeAt(0),C=/^[a-f0-9?-]+$/i;m.exports=function(I){for(var v,E,y,w,O,b,_,q,U,$=[],j=I,k=0,z=j.charCodeAt(k),B=j.length,D=[{nodes:$}],F=0,G="",H="",J="";k<B;)if(z<=32){v=k;do{v+=1,z=j.charCodeAt(v)}while(z<=32);w=j.slice(k,v),y=$[$.length-1],z===n&&F?J=w:y&&"div"===y.type?(y.after=w,y.sourceEndIndex+=w.length):z===l||z===h||z===u&&j.charCodeAt(v+1)!==f&&(!U||U&&"function"===U.type&&"calc"!==U.value)?H=w:$.push({type:"space",sourceIndex:k,sourceEndIndex:v,value:w}),k=v}else if(z===c||z===t){v=k,w={type:"string",sourceIndex:k,quote:E=z===c?"'":'"'};do{if(O=!1,~(v=j.indexOf(E,v+1)))for(b=v;j.charCodeAt(b-1)===s;)b-=1,O=!O;else v=(j+=E).length-1,w.unclosed=!0}while(O);w.value=j.slice(k+1,v),w.sourceEndIndex=w.unclosed?v:v+1,$.push(w),k=v+1,z=j.charCodeAt(k)}else if(z===u&&j.charCodeAt(k+1)===f)w={type:"comment",sourceIndex:k,sourceEndIndex:(v=j.indexOf("*/",k))+2},-1===v&&(w.unclosed=!0,v=j.length,w.sourceEndIndex=v),w.value=j.slice(k+2,v),$.push(w),k=v+2,z=j.charCodeAt(k);else if(z!==u&&z!==f||!U||"function"!==U.type||"calc"!==U.value)if(z===u||z===l||z===h)w=j[k],$.push({type:"div",sourceIndex:k-H.length,sourceEndIndex:k+w.length,value:w,before:H,after:""}),H="",k+=1,z=j.charCodeAt(k);else if(o===z){v=k;do{v+=1,z=j.charCodeAt(v)}while(z<=32);if(q=k,w={type:"function",sourceIndex:k-G.length,value:G,before:j.slice(q+1,v)},k=v,"url"===G&&z!==c&&z!==t){v-=1;do{if(O=!1,~(v=j.indexOf(")",v+1)))for(b=v;j.charCodeAt(b-1)===s;)b-=1,O=!O;else v=(j+=")").length-1,w.unclosed=!0}while(O);_=v;do{_-=1,z=j.charCodeAt(_)}while(z<=32);q<_?(w.nodes=k!==_+1?[{type:"word",sourceIndex:k,sourceEndIndex:_+1,value:j.slice(k,_+1)}]:[],w.unclosed&&_+1!==v?(w.after="",w.nodes.push({type:"space",sourceIndex:_+1,sourceEndIndex:v,value:j.slice(_+1,v)})):(w.after=j.slice(_+1,v),w.sourceEndIndex=v)):(w.after="",w.nodes=[]),k=v+1,w.sourceEndIndex=w.unclosed?v:k,z=j.charCodeAt(k),$.push(w)}else F+=1,w.after="",w.sourceEndIndex=k+1,$.push(w),D.push(w),$=w.nodes=[],U=w;G=""}else if(n===z&&F)k+=1,z=j.charCodeAt(k),U.after=J,U.sourceEndIndex+=J.length,J="",F-=1,D[D.length-1].sourceEndIndex=k,D.pop(),$=(U=D[F]).nodes;else{v=k;do{z===s&&(v+=1),v+=1,z=j.charCodeAt(v)}while(v<B&&!(z<=32||z===c||z===t||z===l||z===h||z===u||z===o||z===f&&U&&"function"===U.type&&"calc"===U.value||z===u&&"function"===U.type&&"calc"===U.value||z===n&&F));w=j.slice(k,v),o===z?G=w:p!==w.charCodeAt(0)&&x!==w.charCodeAt(0)||A!==w.charCodeAt(1)||!C.test(w.slice(2))?$.push({type:"word",sourceIndex:k,sourceEndIndex:v,value:w}):$.push({type:"unicode-range",sourceIndex:k,sourceEndIndex:v,value:w}),k=v}else w=j[k],$.push({type:"word",sourceIndex:k-H.length,sourceEndIndex:k+w.length,value:w}),k+=1,z=j.charCodeAt(k);for(k=D.length-1;k;k-=1)D[k].unclosed=!0,D[k].sourceEndIndex=j.length;return D[0].nodes}},110,[]);
__d(function(g,r,_i,a,m,e,d){m.exports=function n(o,t,f){var i,s,c,u;for(i=0,s=o.length;i<s;i+=1)c=o[i],f||(u=t(c,i,o)),!1!==u&&"function"===c.type&&Array.isArray(c.nodes)&&n(c.nodes,t,f),f&&t(c,i,o)}},111,[]);
__d(function(g,r,_i,a,m,e,d){function n(n,t){var u,f,i=n.type,s=n.value;return t&&void 0!==(f=t(n))?f:"word"===i||"space"===i?s:"string"===i?(u=n.quote||"")+s+(n.unclosed?"":u):"comment"===i?"/*"+s+(n.unclosed?"":"*/"):"div"===i?(n.before||"")+s+(n.after||""):Array.isArray(n.nodes)?(u=o(n.nodes,t),"function"!==i?u:s+"("+(n.before||"")+u+(n.after||"")+(n.unclosed?"":")")):s}function o(o,t){var u,f;if(Array.isArray(o)){for(u="",f=o.length-1;~f;f-=1)u=n(o[f],t)+u;return u}return n(o,t)}m.exports=o},112,[]);
__d(function(g,r,i,a,m,e,d){var t="-".charCodeAt(0),o="+".charCodeAt(0),c=".".charCodeAt(0),h="e".charCodeAt(0),A="E".charCodeAt(0);function C(h){var A,C=h.charCodeAt(0);if(C===o||C===t){if((A=h.charCodeAt(1))>=48&&A<=57)return!0;var n=h.charCodeAt(2);return A===c&&n>=48&&n<=57}return C===c?(A=h.charCodeAt(1))>=48&&A<=57:C>=48&&C<=57}m.exports=function(n){var f,u,v,l=0,s=n.length;if(0===s||!C(n))return!1;for((f=n.charCodeAt(l))!==o&&f!==t||l++;l<s&&!((f=n.charCodeAt(l))<48||f>57);)l+=1;if(f=n.charCodeAt(l),u=n.charCodeAt(l+1),f===c&&u>=48&&u<=57)for(l+=2;l<s&&!((f=n.charCodeAt(l))<48||f>57);)l+=1;if(f=n.charCodeAt(l),u=n.charCodeAt(l+1),v=n.charCodeAt(l+2),(f===h||f===A)&&(u>=48&&u<=57||(u===o||u===t)&&v>=48&&v<=57))for(l+=u===o||u===t?3:2;l<s&&!((f=n.charCodeAt(l))<48||f>57);)l+=1;return{number:n.slice(0,l),unit:n.slice(l)}}},113,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return t}});const t=(0,r(d[0]).createContext)(!1)},114,[9]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Ending=function(){const e=(0,l.c)(73),{ending:y,page:k}=(0,c.useTexts)(),x=(0,c.useLocale)(),_="de"===x?"en":"de",b=t.links.news[x];let L;e[0]!==b?(L={guides:t.links.guides,news:b,apps:t.links.apps,code:t.links.code,contribute:t.links.contribute,security:t.links.security},e[0]=b,e[1]=L):L=e[1];const S=L;let v,T,z,M,w,H,O,P,W;e[2]===Symbol.for("react.memo_cache_sentinel")?(v={tone:"noon"},T=(0,f.css)(u.default.ending,"tone-noon"),e[2]=v,e[3]=T):(v=e[2],T=e[3]);e[4]===Symbol.for("react.memo_cache_sentinel")?(z=(0,f.css)(u.default.column),e[4]=z):z=e[4];e[5]===Symbol.for("react.memo_cache_sentinel")?(M=(0,f.css)(u.default.title),e[5]=M):M=e[5];e[6]!==y.title?(w=(0,p.jsx)(h.Heading,{level:2,id:"ending-title",style:M,children:y.title}),e[6]=y.title,e[7]=w):w=e[7];e[8]===Symbol.for("react.memo_cache_sentinel")?(H=(0,f.css)(u.default.people),e[8]=H):H=e[8];e[9]!==y.places?(O=j.map(e=>{const{of:l,facing:n,place:t,emoji:c}=e;return(0,p.jsxs)(s.default,{style:(0,f.css)(u.default.person,u.default[l]),children:[(0,p.jsxs)(s.default,{style:(0,f.css)(u.default.slip,"on-slip"),children:[(0,p.jsx)(h.Text,{as:"box",size:"small",soft:!0,style:(0,f.css)(u.default.place),children:y.places[t].place}),(0,p.jsx)(h.SlipTitle,{emoji:c,style:(0,f.css)(u.default.what),children:y.places[t].title})]}),(0,p.jsx)(h.Head,{of:l,facing:n,view:"left"===n?"-60 -690 860 1490":"-800 -690 860 1490",style:(0,f.css)(u.default.head)})]},l)}),e[9]=y.places,e[10]=O):O=e[10];e[11]!==O?(P=(0,p.jsx)(s.default,{style:H,children:O}),e[11]=O,e[12]=P):P=e[12];e[13]===Symbol.for("react.memo_cache_sentinel")?(W=(0,f.css)(u.default.more),e[13]=W):W=e[13];const A=y.linksLabel;let E,G;e[14]===Symbol.for("react.memo_cache_sentinel")?(E=(0,f.css)(u.default.links),e[14]=E):E=e[14];e[15]!==S?(G=Object.keys(S),e[15]=S,e[16]=G):G=e[16];const N=G;let q,B;e[17]!==y.links||e[18]!==N||e[19]!==S?(q=N.map(e=>(0,p.jsx)(s.default,{role:"listitem",children:(0,p.jsx)(h.Link,{href:S[e],style:(0,f.css)(u.default.link),children:y.links[e]})},e)),e[17]=y.links,e[18]=N,e[19]=S,e[20]=q):q=e[20];e[21]!==_?(B=(0,o.languageLink)(_),e[21]=_,e[22]=B):B=e[22];const C=k.otherLanguage.label;let D,F,I,J,K,Q,R,U,V,X,Y,Z,$,ee,le,se,ne,te,ie,ce;e[23]===Symbol.for("react.memo_cache_sentinel")?(D=(0,f.css)(u.default.link),e[23]=D):D=e[23];e[24]!==_||e[25]!==k.otherLanguage.label||e[26]!==k.otherLanguage.name||e[27]!==B?(F=(0,p.jsx)(s.default,{role:"listitem",children:(0,p.jsx)(h.Link,{href:B,lang:_,"aria-label":C,style:D,children:k.otherLanguage.name})}),e[24]=_,e[25]=k.otherLanguage.label,e[26]=k.otherLanguage.name,e[27]=B,e[28]=F):F=e[28];e[29]===Symbol.for("react.memo_cache_sentinel")?(I=(0,f.css)(u.default.link),e[29]=I):I=e[29];e[30]!==y.toTop?(J=(0,p.jsx)(s.default,{role:"listitem",children:(0,p.jsx)(h.Link,{href:"#opening",style:I,children:y.toTop})}),e[30]=y.toTop,e[31]=J):J=e[31];e[32]!==y.linksLabel||e[33]!==q||e[34]!==F||e[35]!==J?(K=(0,p.jsxs)(s.default,{role:"list","aria-label":A,style:E,children:[q,F,J]}),e[32]=y.linksLabel,e[33]=q,e[34]=F,e[35]=J,e[36]=K):K=e[36];e[37]===Symbol.for("react.memo_cache_sentinel")?(Q=(0,f.css)(u.default.print),e[37]=Q):Q=e[37];e[38]!==y.privacy||e[39]!==y.scenes?(R=(0,p.jsxs)(h.Text,{size:"small",soft:!0,children:[y.scenes," ",y.privacy]}),e[38]=y.privacy,e[39]=y.scenes,e[40]=R):R=e[40];e[41]===Symbol.for("react.memo_cache_sentinel")?(U=(0,p.jsx)(h.Link,{href:t.links.licence,children:"AGPL-3.0"}),e[41]=U):U=e[41];e[42]!==y.licence?(V=(0,c.fillWith)(y.licence,{licence:U}),e[42]=y.licence,e[43]=V):V=e[43];e[44]===Symbol.for("react.memo_cache_sentinel")?(X=(0,p.jsx)(h.Link,{href:t.links.original,children:"Nootion"}),e[44]=X):X=e[44];e[45]!==y.fork?(Y=(0,p.jsx)(h.Link,{href:t.links.fork,children:y.fork}),e[45]=y.fork,e[46]=Y):Y=e[46];e[47]!==y.creditsMore?(Z=(0,p.jsx)(h.Link,{href:t.links.provenance,children:y.creditsMore}),e[47]=y.creditsMore,e[48]=Z):Z=e[48];e[49]!==y.credits||e[50]!==Y||e[51]!==Z?($=(0,c.fillWith)(y.credits,{original:X,fork:Y,more:Z}),e[49]=y.credits,e[50]=Y,e[51]=Z,e[52]=$):$=e[52];e[53]===Symbol.for("react.memo_cache_sentinel")?(ee=(0,n.inSite)("/licences.txt"),e[53]=ee):ee=e[53];e[54]!==y.notices?(le=(0,p.jsx)(h.Link,{href:ee,children:y.notices}),e[54]=y.notices,e[55]=le):le=e[55];e[56]!==V||e[57]!==$||e[58]!==le?(se=(0,p.jsxs)(h.Text,{size:"small",soft:!0,children:[V," ",$," ",le]}),e[56]=V,e[57]=$,e[58]=le,e[59]=se):se=e[59];e[60]!==R||e[61]!==se?(ne=(0,p.jsxs)(s.default,{style:Q,children:[R,se]}),e[60]=R,e[61]=se,e[62]=ne):ne=e[62];e[63]!==y.imprint?(te=n.imprint.length>0&&(0,p.jsxs)(s.default,{style:(0,f.css)(u.default.imprint),children:[(0,p.jsx)(h.Heading,{level:3,size:"body",children:y.imprint}),(0,p.jsx)(h.Text,{size:"small",soft:!0,children:n.imprint.join("\n")})]}),e[63]=y.imprint,e[64]=te):te=e[64];e[65]!==K||e[66]!==ne||e[67]!==te?(ie=(0,p.jsxs)(s.default,{style:W,children:[K,ne,te]}),e[65]=K,e[66]=ne,e[67]=te,e[68]=ie):ie=e[68];e[69]!==ie||e[70]!==w||e[71]!==P?(ce=(0,p.jsx)(s.default,{role:"contentinfo",id:"ending",dataSet:v,style:T,children:(0,p.jsxs)(s.default,{style:z,children:[w,P,ie]})}),e[69]=ie,e[70]=w,e[71]=P,e[72]=ce):ce=e[72];return ce};var l=r(d[0]),s=e(r(d[1])),n=r(d[2]),t=r(d[3]),c=r(d[4]),o=r(d[5]),f=r(d[6]),h=r(d[7]),u=e(r(d[8])),p=r(d[9]);const j=[{of:'ada',facing:'right',place:'hotel',emoji:'\ud83c\udfa8'},{of:'mia',facing:'left',place:'home',emoji:'\ud83e\udd5b'},{of:'ben',facing:'left',place:'club',emoji:'\ud83c\udfaa'}]},115,[35,56,57,117,58,59,60,61,165,15]);
__d(function(i,t,m,h,n,o,p){n.exports={url:"https://mxmahmoud.github.io",base:"/whispmind",imprint:[]}},116,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"links",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"guide",{enumerable:!0,get:function(){return c}});const o='https://github.com/mxmahmoud/whispmind',t=`${o}/blob/main`,n={code:o,docker:'https://docs.docker.com/get-started/get-docker/',apps:`${o}/releases/latest`,guides:`${t}/README_DETAILS.md#documentation`,allFunctions:`${t}/README_DETAILS.md#all-features`,deployment:`${t}/docs/DEPLOYMENT.md`,compose:`${t}/docs/DEPLOYMENT.md#with-docker-compose-recommended`,https:`${t}/docs/DEPLOYMENT.md#securing-your-instance`,onThePhone:`${t}/docs/DEPLOYMENT.md#installing-the-app-on-a-phone-or-computer`,onTheIphone:`${t}/docs/DESKTOP.md#iphone-and-ipad`,importing:`${t}/docs/DEPLOYMENT.md#importing-from-files`,news:{en:`${t}/CHANGELOG.md`,de:`${t}/changelog/CHANGELOG.de.md`},contribute:`${t}/CONTRIBUTING.md`,security:`${t}/SECURITY.md`,licence:`${t}/LICENSE`,provenance:`${t}/docs/project/PROVENANCE.md`,original:'https://github.com/btronquo/Nootion',fork:'https://github.com/borotj/Nootion'},c=o=>`${t}/${o}`},117,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Button=function(e){const n=(0,t.c)(15),{children:s,kind:b,pressed:h,href:_,onPress:y}=e,S=void 0===b?"paper":b,P=_?"link":"button",j=p[S];let k,x;n[0]===Symbol.for("react.memo_cache_sentinel")?(k=(0,c.css)(u.default.button),n[0]=k):k=n[0];n[1]!==j?(x=[p.button,j,k],n[1]=j,n[2]=x):x=n[2];const v="paper"===S?p.onPaper:p.onStrong;let C,H,z;n[3]!==v?(C=[p.label,v],n[3]=v,n[4]=C):C=n[4];n[5]!==s||n[6]!==C?(H=(0,f.jsx)(l.default,{style:C,children:s}),n[5]=s,n[6]=C,n[7]=H):H=n[7];n[8]!==_||n[9]!==y||n[10]!==h||n[11]!==P||n[12]!==x||n[13]!==H?(z=(0,f.jsx)(o.default,{role:P,href:_,onPress:y,"aria-pressed":h,style:x,children:H}),n[8]=_,n[9]=y,n[10]=h,n[11]=P,n[12]=x,n[13]=H,n[14]=z):z=n[14];return z};var t=r(d[0]),o=e(r(d[1])),n=e(r(d[2])),l=e(r(d[3])),c=r(d[4]),s=r(d[5]),u=e(r(d[6])),f=r(d[7]);const p=n.default.create({button:{alignItems:'center',alignSelf:'flex-start',borderRadius:s.radius.m,justifyContent:'center',minHeight:54,paddingHorizontal:s.space.l,paddingVertical:s.space.s},paper:{backgroundColor:s.color.slip},strong:{backgroundColor:s.color.accent},label:{fontFamily:s.font.text,fontSize:'1.125rem',fontWeight:'600',lineHeight:'1.3'},onPaper:{color:s.color.onSlip},onStrong:{color:s.color.onAccent}})},118,[35,119,89,126,60,128,129,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return P}});var n=r(d[0]),t=e(r(d[1])),o=e(r(d[2])),s=e(r(d[3])),l=e(r(d[4])),u=e(r(d[5])),c=r(d[6]);function f(e){const{children:l,delayLongPress:f,delayPressIn:P,delayPressOut:v,disabled:p,onBlur:C,onContextMenu:_,onFocus:M,onHoverIn:h,onHoverOut:x,onKeyDown:O,onLongPress:E,onPress:H,onPressMove:I,onPressIn:k,onPressOut:L,ref:S,style:j,tabIndex:w,testOnly_hovered:D,testOnly_pressed:K,type:B,...F}=e,[A,N]=y(!0===D),[R,q]=y(!1),[z,G]=y(!0===K),J="function"==typeof l||"function"==typeof j,Q=(0,n.useRef)(null),T=(0,o.default)(S,Q),U=(0,n.useMemo)(()=>({delayLongPress:f,delayPressStart:P,delayPressEnd:v,disabled:p,onLongPress:E,onPress:H,onPressChange:J?G:null,onPressStart:k,onPressMove:I,onPressEnd:L}),[f,P,v,p,E,H,k,I,L,G,J]),V=(0,s.default)(U),{onContextMenu:W,onKeyDown:X}=V;(0,t.default)(Q,{disabled:p,onHoverChange:J?N:null,onHoverStart:h,onHoverEnd:x});const Y={hovered:A,focused:R,pressed:z},Z=(0,n.useCallback)(e=>{e.nativeEvent.target===Q.current&&(J&&q(!1),null!=C&&C(e))},[Q,q,J,C]),$=(0,n.useCallback)(e=>{e.nativeEvent.target===Q.current&&(J&&q(!0),null!=M&&M(e))},[Q,q,J,M]),ee=(0,n.useCallback)(e=>{null!=W&&W(e),null!=_&&_(e)},[_,W]),ne=(0,n.useCallback)(e=>{null!=X&&X(e),null!=O&&O(e)},[O,X]);let te;return te=void 0!==w?w:p?-1:0,(0,c.jsx)(u.default,{...F,...V,"aria-disabled":p??F["aria-disabled"],disabled:p,onBlur:Z,onContextMenu:ee,onFocus:$,onKeyDown:ne,ref:T,style:[p?b.disabled:b.active,"function"==typeof j?j(Y):j],tabIndex:te,unstable_type:B,children:"function"==typeof l?l(Y):l})}function y(e){const[t,o]=(0,n.useState)(!1);return[t||e,o]}const b=l.default.create({active:{cursor:"pointer",touchAction:"manipulation"},disabled:{pointerEvents:"box-none"}}),P=(0,n.memo)(f);P.displayName="Pressable"},119,[9,120,75,124,89,56,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return p}});var e,t=r(d[0]),n=r(d[1]),l=(e=n)&&e.__esModule?e:{default:e};const o={},u={passive:!0},c="react-gui:hover:lock",s="react-gui:hover:unlock";function f(e,t,n){const{bubbles:l=!0,cancelable:u=!0,detail:c}=n||o,s=new CustomEvent(t,{bubbles:l,cancelable:u,detail:c});e.dispatchEvent(s)}function p(e,n){const{disabled:o,onHoverStart:p,onHoverChange:b,onHoverEnd:v}=n,h=(0,l.default)("pointerenter",u),_=(0,l.default)("pointerleave",u),y=(0,l.default)(c,u),T=(0,l.default)(s,u);(0,t.useLayoutEffect)(()=>{const t=e.current;if(null!==t){const n=function(e){null!=v&&v(e),null!=b&&b(!1),_(t,null)},l=function(t){const l=e.current;null!=l&&"touch"!==t.pointerType&&(f(l,s,{detail:{relatedTarget:t.relatedTarget}}),n(t))},u=function(e){null!=p&&p(e),null!=b&&b(!0),_(t,o?null:l)},E=function(t){const l=e.current;if(null!=l&&"touch"!==t.pointerType){f(l,c),u(t);const e=function(e){e.target!==l&&l.contains(e.detail.relatedTarget)&&(u(t),e.stopPropagation())};y(l,o?null:function(e){e.target!==l&&(n(t),e.stopPropagation())}),T(l,o?null:e)}};h(t,o?null:E)}},[h,_,y,T,o,p,b,v,e])}},120,[9,121]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return c}});var e,t=r(d[0]),n=r(d[1]),u=r(d[2]),l=(e=u)&&e.__esModule?e:{default:e};function c(e,u){const c=(0,l.default)(()=>new Map),f=(0,l.default)(()=>(t,l)=>{const f=c.get(t);null!=f&&f(),null==l&&(c.delete(t),l=()=>{});const o=(0,n.addEventListener)(t,e,l,u);return c.set(t,o),o});return(0,t.useLayoutEffect)(()=>()=>{c.forEach(e=>{e()}),c.clear()},[c]),f}},121,[9,122,123]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"addEventListener",{enumerable:!0,get:function(){return u}});const e=()=>{};function t(){return this.cancelBubble}function n(){return this.defaultPrevented}function u(u,o,s,c){const f=c??!1,v=u=>{return s(((o=u).nativeEvent=o,o.persist=e,o.isDefaultPrevented=n,o.isPropagationStopped=t,o));var o};return u.addEventListener(o,v,f),function(){null!=u&&u.removeEventListener(o,v,f)}}},122,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return u}});var t=r(d[0]);const n=Symbol();function u(u){const c=(0,t.useRef)(n);return c.current===n&&(c.current=u()),c.current}},123,[9]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return f}});var e,t=r(d[0]),u=r(d[1]),n=(e=u)&&e.__esModule?e:{default:e};function f(e){const u=(0,t.useRef)(null);u.current??=new n.default(e);const f=u.current;return(0,t.useEffect)(()=>{f.configure(e)},[e,f]),(0,t.useEffect)(()=>()=>{f.reset()},[f]),(0,t.useDebugValue)(e),f.getEventHandlers()}},124,[9,125]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return O}});const t="DELAY",s="ERROR",n="LONG_PRESS_DETECTED",o="NOT_RESPONDER",l="RESPONDER_ACTIVE_LONG_PRESS_START",_="RESPONDER_ACTIVE_PRESS_START",u="RESPONDER_INACTIVE_PRESS_START",c="RESPONDER_RELEASE",E="RESPONDER_TERMINATED",h=Object.freeze({NOT_RESPONDER:{DELAY:s,RESPONDER_GRANT:u,RESPONDER_RELEASE:s,RESPONDER_TERMINATED:s,LONG_PRESS_DETECTED:s},RESPONDER_INACTIVE_PRESS_START:{DELAY:_,RESPONDER_GRANT:s,RESPONDER_RELEASE:o,RESPONDER_TERMINATED:o,LONG_PRESS_DETECTED:s},RESPONDER_ACTIVE_PRESS_START:{DELAY:s,RESPONDER_GRANT:s,RESPONDER_RELEASE:o,RESPONDER_TERMINATED:o,LONG_PRESS_DETECTED:l},RESPONDER_ACTIVE_LONG_PRESS_START:{DELAY:s,RESPONDER_GRANT:s,RESPONDER_RELEASE:o,RESPONDER_TERMINATED:o,LONG_PRESS_DETECTED:l},ERROR:{DELAY:o,RESPONDER_GRANT:u,RESPONDER_RELEASE:o,RESPONDER_TERMINATED:o,LONG_PRESS_DETECTED:o}}),R=t=>t.getAttribute("role"),T=t=>t.tagName.toLowerCase(),P=t=>t===_||t===l,S=t=>"button"===R(t),D=t=>t===u||t===_||t===l,p=t=>{const s=R(t);return"button"===s||"checkbox"===s||"radio"===s||"switch"===s||"tab"===s},v=t=>t===E||t===c,N=t=>{const{key:s,target:n}=t;if("Enter"===s)return!0;if(" "!==s)return!1;const o=T(n);return"button"===o||"input"!==o&&p(n)};var O=class{constructor(t){this._eventHandlers=null,this._isPointerTouch=!1,this._longPressDelayTimeout=null,this._longPressDispatched=!1,this._pressDelayTimeout=null,this._pressOutDelayTimeout=null,this._touchState=o,this._responderElement=null,this._keyupHandler=null,this.configure(t)}configure(t){this._config=t}reset(){this._cancelLongPressDelayTimeout(),this._cancelPressDelayTimeout(),this._cancelPressOutDelayTimeout(),null!=this._keyupHandler&&document.removeEventListener("keyup",this._keyupHandler)}getEventHandlers(){return this._eventHandlers??=this._createEventHandlers(),this._eventHandlers}_createEventHandlers(){const s=(s,n)=>{this._cancelPressOutDelayTimeout(),this._longPressDispatched=!1,this._selectionTerminated=!1,this._touchState=o,this._isPointerTouch="touchstart"===s.nativeEvent.type,this._receiveSignal("RESPONDER_GRANT",s);const l=y(this._config.delayPressStart,0,50);!1!==n&&l>0?this._pressDelayTimeout=setTimeout(()=>{this._receiveSignal(t,s)},l):this._receiveSignal(t,s);const _=y(this._config.delayLongPress,10,450);this._longPressDelayTimeout=setTimeout(()=>{this._handleLongPress(s)},_+l)},n=t=>{this._receiveSignal(c,t)},l=t=>{const{onPress:s}=this._config,{target:_}=t;if(this._touchState!==o&&N(t)){n(t),document.removeEventListener("keyup",l);const o=T(_),u="a"===o||"button"===o||"input"===o||"select"===o||"textarea"===o,c=this._responderElement===_;null!=s&&!u&&c&&s(t),this._responderElement=null}};return{onStartShouldSetResponder:t=>{const{disabled:s}=this._config;return s&&S(t.currentTarget)&&t.stopPropagation(),null==s||!s},onKeyDown:t=>{const{disabled:n}=this._config,{key:_,target:u}=t,c=T(u),E="textarea"===c||"input"===c&&"checkbox"!==u.type;n||E||!N(t)||(this._touchState===o&&(s(t,!1),this._responderElement=u,this._keyupHandler=l,document.addEventListener("keyup",l))," "===_&&"button"!==c&&t.preventDefault(),t.stopPropagation())},onResponderGrant:t=>s(t),onResponderMove:t=>{null!=this._config.onPressMove&&this._config.onPressMove(t);const s=f(t);if(null!=this._touchActivatePosition){const t=this._touchActivatePosition.pageX-s.pageX,n=this._touchActivatePosition.pageY-s.pageY;Math.hypot(t,n)>10&&this._cancelLongPressDelayTimeout()}},onResponderRelease:t=>n(t),onResponderTerminate:t=>{"selectionchange"===t.nativeEvent.type&&(this._selectionTerminated=!0),this._receiveSignal(E,t)},onResponderTerminationRequest:t=>{const{cancelable:s,disabled:n,onLongPress:o}=this._config;return!(!n&&null!=o&&this._isPointerTouch&&"contextmenu"===t.nativeEvent.type)&&(null==s||s)},onClick:t=>{const{disabled:s,onPress:n}=this._config;s?S(t.currentTarget)&&t.stopPropagation():(t.stopPropagation(),this._longPressDispatched||this._selectionTerminated?t.preventDefault():null!=n&&!1===t.altKey&&n(t))},onContextMenu:t=>{const{disabled:s,onLongPress:n}=this._config;s?S(t.currentTarget)&&t.stopPropagation():null!=n&&this._isPointerTouch&&!t.defaultPrevented&&(t.preventDefault(),t.stopPropagation())}}}_receiveSignal(t,n){const l=this._touchState;let _=null;null!=h[l]&&(_=h[l][t]),this._touchState===o&&t===c||(null==_||_===s?console.error(`PressResponder: Invalid signal ${t} for state ${l} on responder`):l!==_&&(this._performTransitionSideEffects(l,_,t,n),this._touchState=_))}_performTransitionSideEffects(t,s,o,_){if(v(o)&&(setTimeout(()=>{this._isPointerTouch=!1},0),this._touchActivatePosition=null,this._cancelLongPressDelayTimeout()),D(t)&&o===n){const{onLongPress:t}=this._config;null!=t&&null==_.nativeEvent.key&&(t(_),this._longPressDispatched=!0)}const u=P(t),E=P(s);if(!u&&E?this._activate(_):u&&!E&&this._deactivate(_),D(t)&&o===c){const{onLongPress:s,onPress:n}=this._config;if(null!=n){null!=s&&t===l||E||u||(this._activate(_),this._deactivate(_))}}this._cancelPressDelayTimeout()}_activate(t){const{onPressChange:s,onPressStart:n}=this._config,o=f(t);this._touchActivatePosition={pageX:o.pageX,pageY:o.pageY},null!=n&&n(t),null!=s&&s(!0)}_deactivate(t){const{onPressChange:s,onPressEnd:n}=this._config;function o(){null!=n&&n(t),null!=s&&s(!1)}const l=y(this._config.delayPressEnd);l>0?this._pressOutDelayTimeout=setTimeout(()=>{o()},l):o()}_handleLongPress(t){this._touchState!==_&&this._touchState!==l||this._receiveSignal(n,t)}_cancelLongPressDelayTimeout(){null!=this._longPressDelayTimeout&&(clearTimeout(this._longPressDelayTimeout),this._longPressDelayTimeout=null)}_cancelPressDelayTimeout(){null!=this._pressDelayTimeout&&(clearTimeout(this._pressDelayTimeout),this._pressDelayTimeout=null)}_cancelPressOutDelayTimeout(){null!=this._pressOutDelayTimeout&&(clearTimeout(this._pressOutDelayTimeout),this._pressOutDelayTimeout=null)}};function y(t,s=0,n=0){return Math.max(s,t??n)}function f(t){const{changedTouches:s,touches:n}=t.nativeEvent;return n?.[0]??s?.[0]??t.nativeEvent}},125,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"default",{enumerable:!0,get:function(){return w}});var t=r(d[0]),o=r(d[1]),n=e(r(d[2])),l=e(r(d[3])),s=e(r(d[4])),p=r(d[5]),u=e(r(d[6])),c=e(r(d[7])),S=e(r(d[8])),h=e(r(d[9])),R=e(r(d[10])),f=e(r(d[11])),b=r(d[12]);const x=new Set([...o.defaultProps,...o.accessibilityProps,...o.clickProps,...o.focusProps,...o.keyboardProps,...o.mouseProps,...o.touchProps,...o.styleProps,"disabled","href","lang","pointerEvents"]),w=e=>{const{ellipsizeMode:o,hrefAttrs:R,numberOfLines:w,onClick:C,onLayout:y,onPress:k,onMoveShouldSetResponder:P,onMoveShouldSetResponderCapture:M,onResponderEnd:L,onResponderGrant:O,onResponderMove:_,onResponderReject:W,onResponderRelease:A,onResponderStart:T,onResponderTerminate:j,onResponderTerminationRequest:$,onScrollShouldSetResponder:D,onScrollShouldSetResponderCapture:E,onSelectionChangeShouldSetResponder:H,onSelectionChangeShouldSetResponderCapture:q,onStartShouldSetResponder:z,onStartShouldSetResponderCapture:G,onTextLayout:B,ref:N,selectable:F,unstable_type:I}=e,J=(0,t.useContext)(f.default),K=(0,t.useRef)(null),{direction:Q}=(0,p.useLocaleContext)(),U=null!=e.href?"a":J?"span":"div";(0,s.default)(K,U,y),(0,S.default)(K,U,J?void 0:B,w),(0,c.default)(K,{onMoveShouldSetResponder:P,onMoveShouldSetResponderCapture:M,onResponderEnd:L,onResponderGrant:O,onResponderMove:_,onResponderReject:W,onResponderRelease:A,onResponderStart:T,onResponderTerminate:j,onResponderTerminationRequest:$,onScrollShouldSetResponder:D,onScrollShouldSetResponderCapture:E,onSelectionChangeShouldSetResponder:H,onSelectionChangeShouldSetResponderCapture:q,onStartShouldSetResponder:z,onStartShouldSetResponderCapture:G});const V=(0,t.useCallback)(e=>{null!=C?C(e):null!=k&&(e.stopPropagation(),k(e))},[C,k]),X=null!=e.lang?(0,p.getLocaleDirection)(e.lang):null,Y=e.dir||X,Z=Y||Q,ee=(0,n.default)(e,x);if(ee.dir=Y,J||(ee.dir=Y??"auto"),"button"!==I&&"reset"!==I&&"submit"!==I||(ee.type=I),(C||k)&&(ee.onClick=V),ee.style=[null!=w&&w>1&&{WebkitLineClamp:w},!0===J?v.textHasAncestor$raw:v.text$raw,1===w&&v.textOneLine,null!=w&&w>1&&v.textMultiLine,"clip"===o&&v.textClip,e.style,!0===F&&v.selectable,!1===F&&v.notSelectable,k&&v.pressable],null!=e.href&&null!=R){const{download:e,rel:t,target:o}=R;null!=e&&(ee.download=e),null!=t&&(ee.rel=t),"string"==typeof o&&(ee.target="_"!==o.charAt(0)?"_"+o:o)}const te=(0,u.default)(K,l.default,N);ee.ref=te;const oe=(0,h.default)(U,ee,{writingDirection:Z});return J?oe:(0,b.jsx)(f.default.Provider,{value:!0,children:oe})};w.displayName="Text";const C={backgroundColor:"transparent",border:"0 solid black",boxSizing:"border-box",color:"black",display:"inline",flexShrink:0,font:"14px System",listStyle:"none",margin:0,minHeight:0,minWidth:0,padding:0,position:"relative",textAlign:"start",textDecoration:"none",whiteSpace:"pre-wrap",wordWrap:"break-word"},v=R.default.create({text$raw:C,textHasAncestor$raw:{...C,color:"inherit",font:"inherit",textAlign:"inherit",whiteSpace:"inherit"},textOneLine:{maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",wordWrap:"normal"},textMultiLine:{display:"-webkit-box",maxWidth:"100%",overflow:"clip",textOverflow:"ellipsis",WebkitBoxOrient:"vertical"},textClip:{textOverflow:"clip"},notSelectable:{userSelect:"none"},selectable:{userSelect:"text"},pressable:{cursor:"pointer"}})},126,[9,63,64,65,71,73,75,77,127,84,89,114,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"default",{enumerable:!0,get:function(){return f}}),Object.defineProperty(e,"measureTextLines",{enumerable:!0,get:function(){return c}});var t=r(d[0]);const n={ascender:0,capHeight:0,descender:0,xHeight:0},o=new Map;let l;function u(t){const{fontFamily:u,fontSize:s,fontStyle:c,fontWeight:f}=getComputedStyle(t),h=`${c} ${f} ${s} ${u}`;let p=o.get(h);if(null!=p)return p;if(l??=document.createElement("canvas").getContext("2d"),null==l)return n;l.font=h;const{fontBoundingBoxAscent:b,fontBoundingBoxDescent:x}=l.measureText("");return p={ascender:b,capHeight:l.measureText("T").actualBoundingBoxAscent,descender:x,xHeight:l.measureText("x").actualBoundingBoxAscent},o.set(h,p),p}const s=/\s/;function c(t,n){const o=getComputedStyle(t),l=t.getBoundingClientRect(),c=l.height-Number.parseFloat(o.borderTopWidth)-Number.parseFloat(o.borderBottomWidth)-Number.parseFloat(o.paddingTop)-Number.parseFloat(o.paddingBottom),f=l.left+t.clientLeft+Number.parseFloat(o.paddingLeft),h="visible"!==o.overflowX,p=l.left+t.clientLeft,b=p+t.clientWidth,x=[],v=document.createRange(),y=document.createTreeWalker(t,NodeFilter.SHOW_TEXT);let L=null,B=null;for(let n=y.nextNode();null!=n;n=y.nextNode()){let o=0;for(const l of n.nodeValue??""){v.setStart(n,o),o+=l.length,v.setEnd(n,o);const c=v.getClientRects()[0];if(null==c){null!=L&&(L.text+=l);continue}if(h&&(c.right<=p||c.left>=b))continue;const f=h?Math.max(c.left,p):c.left,y=h?Math.min(c.right,b):c.right;(null==L||null==B||c.top>B.top+1&&c.bottom>B.bottom+1)&&(L={metrics:u(n.parentElement??t),text:"",top:c.top,left:f,right:f,inkLeft:f,inkRight:f},x.push(L)),B=c,L.text+=l,L.top=Math.min(L.top,c.top),L.left=Math.min(L.left,f),L.right=Math.max(L.right,y),s.test(l)||(L.inkLeft=L.left,L.inkRight=L.right)}}const R=x[0]?.top??0;return(null!=n&&n>0?x.slice(0,n):x).map(({metrics:t,text:n,top:o,inkLeft:l,inkRight:u},s)=>({...t,height:(x[s+1]?.top??R+c)-o,text:n,width:u-l,x:l-f,y:o-R}))}function f(n,l,u,s){const f=(0,t.useRef)(u),h=null!=u;(0,t.useLayoutEffect)(()=>{f.current=u}),(0,t.useLayoutEffect)(()=>{const t=n.current;if(!h||null==t||"undefined"==typeof ResizeObserver)return;let l="";const u=()=>{if(0===t.getClientRects().length)return;const n=c(t,s),o=JSON.stringify(n);o!==l&&(l=o,f.current?.({nativeEvent:{lines:n,target:t},timeStamp:Date.now()}))},p=()=>{o.clear(),u()},b=new ResizeObserver(u),x=new MutationObserver(u);b.observe(t),x.observe(t,{attributeFilter:["class","dir","lang","style"],childList:!0,characterData:!0,subtree:!0});const v=document.fonts;return v?.addEventListener("loadingdone",p),()=>{b.disconnect(),x.disconnect(),v?.removeEventListener("loadingdone",p)}},[n,l,s,h])}},127,[9]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"color",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"person",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"font",{enumerable:!0,get:function(){return o}}),Object.defineProperty(e,"textSize",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"space",{enumerable:!0,get:function(){return l}}),Object.defineProperty(e,"radius",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"motion",{enumerable:!0,get:function(){return s}});const t={sky:'var(--sky)',slip:'var(--slip)',onSlip:'var(--on-slip)',well:'var(--well)',doing:'var(--doing)',done:'var(--done)',ink:'var(--ink)',inkSoft:'var(--ink-soft)',line:'var(--line)',accent:'var(--accent)',onAccent:'var(--on-accent)'},n={ada:'var(--ada)',ben:'var(--ben)',mia:'var(--mia)'},o={display:'var(--font-display)',text:'var(--font-text)',mono:'var(--font-mono)'},c={small:'var(--text-small)',body:'var(--text-body)',lead:'var(--text-lead)',group:'var(--text-group)',title:'var(--text-title)'},l={xs:4,s:8,m:16,l:24,xl:40,xxl:64,gutter:'var(--space-gutter)',section:'var(--space-section)',below:'var(--space-below)'},u={s:6,m:8,l:10,phone:44},s={quick:160,move:640,stagger:34,easeOut:'cubic-bezier(0.3, 0.9, 0.3, 1)'}},128,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "button": "_3ynNkG_button"
  }, {
    unstable_styles: {
      "button": {
        "$$css": true,
        "_": "_3ynNkG_button"
      }
    }
  }, {});
},129,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Cursor=function(e){const u=(0,l.c)(12),{of:f,name:_,label:h}=e,b=s.person[f];let y,j,v,p,x,M;u[0]!==b?(y=(0,n.vars)({whose:b}),u[0]=b,u[1]=y):y=u[1];u[2]===Symbol.for("react.memo_cache_sentinel")?(j=(0,n.css)(o.default.cursor),u[2]=j):j=u[2];u[3]!==y?(v=[y,j],u[3]=y,u[4]=v):v=u[4];u[5]===Symbol.for("react.memo_cache_sentinel")?(p=(0,n.css)(o.default.name),u[5]=p):p=u[5];u[6]!==_?(x=(0,c.jsx)(t.default,{"aria-hidden":!0,style:p,children:_}),u[6]=_,u[7]=x):x=u[7];u[8]!==h||u[9]!==v||u[10]!==x?(M=(0,c.jsx)(t.default,{role:"img","aria-label":h,style:v,children:x}),u[8]=h,u[9]=v,u[10]=x,u[11]=M):M=u[11];return M};var l=r(d[0]),t=e(r(d[1])),n=r(d[2]),s=r(d[3]),o=e(r(d[4])),c=r(d[5])},130,[35,126,60,128,131,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "cursor": "pb_nFq_cursor",
    "name": "pb_nFq_name"
  }, {
    unstable_styles: {
      "cursor": {
        "$$css": true,
        "_": "pb_nFq_cursor"
      },
      "name": {
        "$$css": true,
        "_": "pb_nFq_name"
      }
    }
  }, {});
},131,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Film=function(e){const _=(0,s.c)(38),{clip:b,alt:S,sound:k}=e,N=void 0!==k&&k,$=(0,o.useTexts)().day.recording,w=`${b}-${(0,o.useLocale)()}`,[M,T]=(0,l.useState)(!1),z=c.default[w];if(!z)return null;const[F,H,L]=z;let C;_[0]===Symbol.for("react.memo_cache_sentinel")?(C=(0,v.jsxs)("svg",{viewBox:"0 0 48 48","aria-hidden":"true",children:[(0,v.jsx)("circle",{cx:"24",cy:"24",r:"22"}),(0,v.jsx)("path",{d:"M19 14.5v19L34.5 24Z",fill:"currentColor",stroke:"none"})]}),_[0]=C):C=_[0];const P=N?$.playWithSound:$.play;let W;_[1]!==P?(W=(0,v.jsxs)("span",{className:h.default.label,children:[C,P]}),_[1]=P,_[2]=W):W=_[2];const B=W,I=`/clips/${w}.avif`;let O,Z;_[3]!==I?(O=(0,n.inSite)(I),_[3]=I,_[4]=O):O=_[4];_[5]!==O?(Z=(0,v.jsx)("source",{srcSet:O,type:"image/avif"}),_[5]=O,_[6]=Z):Z=_[6];const q=`/clips/${w}.webp`;let A;_[7]!==q?(A=(0,n.inSite)(q),_[7]=q,_[8]=A):A=_[8];const D=M?"":S;let E,G,J,K,Q,R;_[9]!==H||_[10]!==D||_[11]!==A||_[12]!==F?(E=(0,v.jsx)("img",{className:h.default.still,src:A,alt:D,width:F,height:H,loading:"lazy",decoding:"async"}),_[9]=H,_[10]=D,_[11]=A,_[12]=F,_[13]=E):E=_[13];_[14]!==E||_[15]!==Z?(G=(0,v.jsxs)("picture",{children:[Z,E]}),_[14]=E,_[15]=Z,_[16]=G):G=_[16];_[17]!==S||_[18]!==H||_[19]!==B||_[20]!==w||_[21]!==M||_[22]!==L||_[23]!==N||_[24]!==$.length||_[25]!==F?(J=M?(0,v.jsx)(p.Player,{name:w,width:F,height:H,seconds:L,alt:S,sound:N,begins:!0}):(0,v.jsxs)(v.Fragment,{children:[(0,v.jsx)("button",{type:"button",className:h.default.start,onClick:()=>(0,t.flushSync)(()=>T(!0)),children:B}),(0,v.jsx)("noscript",{children:(0,v.jsx)("a",{className:h.default.start,href:(0,n.inSite)(`/clips/${w}.mp4`),children:B})}),(0,v.jsx)(y.Text,{as:"box",size:"small",soft:!0,style:(0,u.css)(h.default.length),children:(0,o.fill)(N?$.length.sound:$.length.silent,{seconds:L})})]}),_[17]=S,_[18]=H,_[19]=B,_[20]=w,_[21]=M,_[22]=L,_[23]=N,_[24]=$.length,_[25]=F,_[26]=J):J=_[26];_[27]!==G||_[28]!==J?(K=(0,v.jsxs)("div",{className:`on-slip ${h.default.card}`,children:[G,J]}),_[27]=G,_[28]=J,_[29]=K):K=_[29];_[30]!==w||_[31]!==N||_[32]!==$.spoken||_[33]!==$.voices?(Q=N?(0,v.jsxs)("div",{className:h.default.below,children:[(0,v.jsx)(y.Text,{size:"small",soft:!0,style:(0,u.css)(h.default.voices),children:$.voices}),(0,v.jsx)(f.Fold,{title:$.spoken,children:(0,v.jsx)("dl",{className:h.default.spoken,"data-html":`spoken-${w}`,dangerouslySetInnerHTML:{__html:(0,x.inHtml)(`spoken-${w}`,()=>(0,j.default)(w))},suppressHydrationWarning:!0})})]}):null,_[30]=w,_[31]=N,_[32]=$.spoken,_[33]=$.voices,_[34]=Q):Q=_[34];_[35]!==K||_[36]!==Q?(R=(0,v.jsxs)("div",{className:h.default.film,children:[K,Q]}),_[35]=K,_[36]=Q,_[37]=R):R=_[37];return R};var s=r(d[0]),l=r(d[1]),t=r(d[2]),n=r(d[3]),c=e(r(d[4])),o=r(d[5]),u=r(d[6]),h=e(r(d[7])),f=r(d[8]),x=r(d[9]),p=r(d[10]),j=e(r(d[11])),y=r(d[12]),v=r(d[13])},132,[35,9,11,57,133,58,60,134,135,138,139,141,137,15]);
__d(function(e,n,o,t,s,d,i){s.exports={"ask-de":[1920,1200,12],"ask-en":[1920,1200,12],"assistant-de":[1920,1200,17],"assistant-en":[1920,1200,17],"form-de":[1920,1200,10],"form-en":[1920,1200,10],"phone-de":[1920,1200,10],"phone-en":[1920,1200,10],"routine-de":[1920,1200,13],"routine-en":[1920,1200,12],"together-de":[1920,1200,10],"together-en":[1920,1200,11],"views-de":[1920,1200,11],"views-en":[1920,1200,12],"voice-de":[1920,1200,19],"voice-en":[1920,1200,17],"whole-de":[1920,1200,22],"whole-en":[1920,1200,22]}},133,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "label": "m_SwSG_label",
    "still": "m_SwSG_still",
    "length": "m_SwSG_length",
    "below": "m_SwSG_below",
    "film": "m_SwSG_film",
    "start": "m_SwSG_start",
    "voices": "m_SwSG_voices",
    "card": "m_SwSG_card",
    "spoken": "m_SwSG_spoken"
  }, {
    unstable_styles: {
      "label": {
        "$$css": true,
        "_": "m_SwSG_label"
      },
      "still": {
        "$$css": true,
        "_": "m_SwSG_still"
      },
      "length": {
        "$$css": true,
        "_": "m_SwSG_length"
      },
      "below": {
        "$$css": true,
        "_": "m_SwSG_below"
      },
      "film": {
        "$$css": true,
        "_": "m_SwSG_film"
      },
      "start": {
        "$$css": true,
        "_": "m_SwSG_start"
      },
      "voices": {
        "$$css": true,
        "_": "m_SwSG_voices"
      },
      "card": {
        "$$css": true,
        "_": "m_SwSG_card"
      },
      "spoken": {
        "$$css": true,
        "_": "m_SwSG_spoken"
      }
    }
  }, {});
},134,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),_e.Fold=function(e){const t=(0,s.c)(9),{title:f,children:o,style:_}=e;let h,x,j,y;t[0]===Symbol.for("react.memo_cache_sentinel")?(h=(0,u.jsx)("span",{className:c.default.sign}),t[0]=h):h=t[0];t[1]!==f?(x=(0,u.jsxs)("summary",{className:c.default.head,children:[h,(0,u.jsx)("span",{className:c.default.title,children:f})]}),t[1]=f,t[2]=x):x=t[2];t[3]!==o||t[4]!==_?(j="string"==typeof o?(0,u.jsx)(n.Text,{size:"small",soft:!0,style:[(0,l.css)(c.default.text),_],children:o}):o,t[3]=o,t[4]=_,t[5]=j):j=t[5];t[6]!==x||t[7]!==j?(y=(0,u.jsxs)("details",{className:c.default.fold,children:[x,j]}),t[6]=x,t[7]=j,t[8]=y):y=t[8];return y};var e,s=r(d[0]),l=r(d[1]),t=r(d[2]),c=(e=t)&&e.__esModule?e:{default:e},n=r(d[3]),u=r(d[4])},135,[35,60,136,137,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "sign": "_4U6sWa_sign",
    "fold": "_4U6sWa_fold",
    "title": "_4U6sWa_title",
    "text": "_4U6sWa_text",
    "head": "_4U6sWa_head"
  }, {
    unstable_styles: {
      "sign": {
        "$$css": true,
        "_": "_4U6sWa_sign"
      },
      "fold": {
        "$$css": true,
        "_": "_4U6sWa_fold"
      },
      "title": {
        "$$css": true,
        "_": "_4U6sWa_title"
      },
      "text": {
        "$$css": true,
        "_": "_4U6sWa_text"
      },
      "head": {
        "$$css": true,
        "_": "_4U6sWa_head"
      }
    }
  }, {});
},136,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Text=function(e){const o=(0,t.c)(17);let n,c,u,y,p;o[0]!==e?(({as:u,size:y,soft:p,style:c,...n}=e),o[0]=e,o[1]=n,o[2]=c,o[3]=u,o[4]=y,o[5]=p):(n=o[1],c=o[2],u=o[3],y=o[4],p=o[5]);const b=void 0===u?"paragraph":u,x=void 0===y?"body":y,z=void 0!==p&&p;if("inline"===b){let e;return o[6]!==n||o[7]!==c?(e=(0,s.jsx)(l.default,{...n,style:c}),o[6]=n,o[7]=c,o[8]=e):e=o[8],e}const S="paragraph"===b?"paragraph":void 0,h=f[x],v=z&&f.soft;let _,j;o[9]!==c||o[10]!==h||o[11]!==v?(_=[f.base,h,v,c],o[9]=c,o[10]=h,o[11]=v,o[12]=_):_=o[12];o[13]!==n||o[14]!==S||o[15]!==_?(j=(0,s.jsx)(l.default,{role:S,...n,style:_}),o[13]=n,o[14]=S,o[15]=_,o[16]=j):j=o[16];return j};var t=r(d[0]),o=e(r(d[1])),l=e(r(d[2])),n=r(d[3]),s=r(d[4]);const f=o.default.create({base:{color:n.color.ink,display:'block',fontFamily:n.font.text,fontVariant:['lining-nums']},small:{fontSize:n.textSize.small,lineHeight:'1.5'},body:{fontSize:n.textSize.body,lineHeight:'1.55'},lead:{fontSize:n.textSize.lead,lineHeight:'1.5'},soft:{color:n.color.inkSoft}})},137,[35,89,126,128,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"inHtml",{enumerable:!0,get:function(){return n}});const t=new Map;if('undefined'!=typeof document)for(const n of document.querySelectorAll('[data-html]'))t.set(n.getAttribute('data-html'),n.innerHTML);const n=(n,o)=>'undefined'==typeof document?o():t.get(n)??''},138,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),_e.Player=function(e){const o=(0,t.c)(59),{name:j,width:w,height:_,seconds:S,alt:k,poster:M,sound:C,begins:N}=e,O=void 0!==C&&C,$=void 0!==N&&N,A=(0,s.useTexts)().day.recording,E=(0,s.useLocale)(),F=(0,n.useRef)(null),L=(0,n.useRef)(null),[T,P]=(0,n.useState)(!1),[q,D]=(0,n.useState)(!O),[R,V]=(0,n.useState)(0),[B,I]=(0,n.useState)(!1);let K;o[0]===Symbol.for("react.memo_cache_sentinel")?(K=()=>I(!0),o[0]=K):K=o[0];const U=K;let Z,z,G,H,J;o[1]!==$?(Z=()=>{$&&(F.current.play().catch(x),L.current.focus({preventScroll:!0}))},z=[$],o[1]=$,o[2]=Z,o[3]=z):(Z=o[2],z=o[3]);(0,n.useLayoutEffect)(Z,z),o[4]!==T?(G=()=>{if(!T)return;let e=0;const t=()=>{const{currentTime:n,duration:l}=F.current;V(n/l||0),e=requestAnimationFrame(t)};return t(),()=>cancelAnimationFrame(e)},H=[T],o[4]=T,o[5]=G,o[6]=H):(G=o[5],H=o[6]);(0,n.useEffect)(G,H),o[7]!==T?(J=()=>{T?F.current.pause():F.current.play().catch(v)},o[7]=T,o[8]=J):J=o[8];const Q=J;let W;o[9]===Symbol.for("react.memo_cache_sentinel")?(W=e=>{const{duration:t}=F.current;t&&(F.current.currentTime=Math.min(e*t,t-.1)),V(e)},o[9]=W):W=o[9];const X=W;let Y;o[10]===Symbol.for("react.memo_cache_sentinel")?(Y=async()=>{const e=F.current;if(!e.requestFullscreen)return void e.webkitEnterFullscreen?.();await e.requestFullscreen().catch(b);const{orientation:t}=screen;await(t?.lock?.("landscape").catch(y))},o[10]=Y):Y=o[10];const ee=Y;let te,ne,ae,le;o[11]===Symbol.for("react.memo_cache_sentinel")?(te=()=>P(!0),ne=()=>P(!1),ae=()=>{P(!1),X(0)},le=e=>D(e.currentTarget.muted),o[11]=te,o[12]=ne,o[13]=ae,o[14]=le):(te=o[11],ne=o[12],ae=o[13],le=o[14]);const se=`/clips/${j}.mp4`;let re;o[15]!==se?(re=(0,l.inSite)(se),o[15]=se,o[16]=re):re=o[16];const ce=`video/mp4; codecs="avc1.640032${O?", mp4a.40.2":""}"`;let oe;o[17]!==re||o[18]!==ce?(oe=(0,p.jsx)("source",{src:re,type:ce}),o[17]=re,o[18]=ce,o[19]=oe):oe=o[19];const ue=`/clips/${j}.webm`;let ie;o[20]!==ue?(ie=(0,l.inSite)(ue),o[20]=ue,o[21]=ie):ie=o[21];const de=`video/webm; codecs="av01.0.08M.08${O?", opus":""}"`;let fe,me,pe,he,ye;o[22]!==ie||o[23]!==de?(fe=(0,p.jsx)("source",{src:ie,type:de,onError:U}),o[22]=ie,o[23]=de,o[24]=fe):fe=o[24];o[25]!==E||o[26]!==j||o[27]!==O||o[28]!==A.subtitles?(me=O?(0,p.jsx)("track",{kind:"captions",src:(0,l.inSite)(`/clips/${j}.vtt`),srcLang:E,label:A.subtitles}):null,o[25]=E,o[26]=j,o[27]=O,o[28]=A.subtitles,o[29]=me):me=o[29];o[30]!==k||o[31]!==_||o[32]!==M||o[33]!==q||o[34]!==oe||o[35]!==fe||o[36]!==me||o[37]!==Q||o[38]!==w?(pe=(0,p.jsxs)("video",{ref:F,className:u.default.video,width:w,height:_,poster:M,"aria-label":k,muted:q,playsInline:!0,onClick:Q,onPlay:te,onPause:ne,onEnded:ae,onVolumeChange:le,onError:U,children:[oe,fe,me]}),o[30]=k,o[31]=_,o[32]=M,o[33]=q,o[34]=oe,o[35]=fe,o[36]=me,o[37]=Q,o[38]=w,o[39]=pe):pe=o[39];o[40]!==B||o[41]!==T||o[42]!==S||o[43]!==R||o[44]!==q||o[45]!==O||o[46]!==A.at||o[47]!==A.failed||o[48]!==A.large||o[49]!==A.pause||o[50]!==A.place||o[51]!==A.play||o[52]!==A.soundOff||o[53]!==A.soundOn||o[54]!==Q?(he=B?(0,p.jsx)(f.Text,{role:"alert",style:(0,c.css)(u.default.failed),children:A.failed}):(0,p.jsxs)("div",{className:u.default.controls,children:[(0,p.jsx)("button",{ref:L,type:"button",className:`${u.default.play} ${T?u.default.plays:""}`,"aria-label":T?A.pause:A.play,onClick:Q}),(0,p.jsx)("input",{type:"range",className:u.default.place,"aria-label":A.place,"aria-valuetext":(0,s.fill)(A.at,{at:Math.round(R*S),all:S}),min:0,max:1,step:"any",value:R,onChange:e=>X(Number(e.target.value)),onKeyDown:e=>{const t=h[e.key];t&&(e.preventDefault(),X(Math.min(1,Math.max(0,R+t/S))))}}),O?(0,p.jsx)("button",{type:"button",className:u.default.sound,"aria-label":q?A.soundOn:A.soundOff,onClick:()=>D(!q),children:(0,p.jsxs)("svg",{viewBox:"0 0 24 24","aria-hidden":"true",children:[(0,p.jsx)("path",{d:"M3 9v6h4l5 4V5L7 9Z",fill:"currentColor"}),(0,p.jsx)("path",{d:q?"m16 9.5 5 5m0-5-5 5":"M15.5 9a4.5 4.5 0 0 1 0 6m2.5-9a8.5 8.5 0 0 1 0 12"})]})}):null,(0,p.jsx)("button",{type:"button",className:u.default.large,onClick:()=>{ee()},children:A.large})]}),o[40]=B,o[41]=T,o[42]=S,o[43]=R,o[44]=q,o[45]=O,o[46]=A.at,o[47]=A.failed,o[48]=A.large,o[49]=A.pause,o[50]=A.place,o[51]=A.play,o[52]=A.soundOff,o[53]=A.soundOn,o[54]=Q,o[55]=he):he=o[55];o[56]!==pe||o[57]!==he?(ye=(0,p.jsxs)(p.Fragment,{children:[pe,he]}),o[56]=pe,o[57]=he,o[58]=ye):ye=o[58];return ye};var e,t=r(d[0]),n=r(d[1]),l=r(d[2]),s=r(d[3]),c=r(d[4]),o=r(d[5]),u=(e=o)&&e.__esModule?e:{default:e},f=r(d[6]),p=r(d[7]);const h={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1};function y(){}function b(){}function v(){}function x(){}},139,[35,9,57,58,60,140,137,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "large": "HFfgtq_large",
    "controls": "HFfgtq_controls",
    "plays": "HFfgtq_plays",
    "failed": "HFfgtq_failed",
    "place": "HFfgtq_place",
    "play": "HFfgtq_play",
    "sound": "HFfgtq_sound",
    "video": "HFfgtq_video"
  }, {
    unstable_styles: {
      "large": {
        "$$css": true,
        "_": "HFfgtq_large"
      },
      "controls": {
        "$$css": true,
        "_": "HFfgtq_controls"
      },
      "plays": {
        "$$css": true,
        "_": "HFfgtq_plays"
      },
      "failed": {
        "$$css": true,
        "_": "HFfgtq_failed"
      },
      "place": {
        "$$css": true,
        "_": "HFfgtq_place"
      },
      "play": {
        "$$css": true,
        "_": "HFfgtq_play"
      },
      "sound": {
        "$$css": true,
        "_": "HFfgtq_sound"
      },
      "video": {
        "$$css": true,
        "_": "HFfgtq_video"
      }
    }
  }, {});
},140,[]);
__d(function(g,r,i,a,m,e,d){m.exports={__esModule:!0,default:()=>''}},141,[]);
__d(function(g,r,i,_a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),_e.flyFrom=function(t,e,{duration:n=o.motion.move,delay:a=0,lift:l}={}){if((0,s.prefersStill)())return null;const f=t.getBoundingClientRect(),[u,y]=[e.x-f.x,e.y-f.y],x=l??h(u,y);return t.animate(p.map(t=>({transformOrigin:'0 0',transform:`translate(${u*(1-t)}px, ${y*(1-t)-Math.sin(Math.PI*t)*x}px) scale(${c(e.width/f.width||1,1,t)})`})),{duration:n,delay:a,fill:'backwards'})},_e.slipFrom=function(t,e,{duration:n=o.motion.move,delay:a=0,lift:l}={}){if((0,s.prefersStill)())return null;const f=t.getBoundingClientRect(),[u,y]=[e.x-f.x,e.y-f.y],x=l??h(u,y);return t.animate(p.map((t,n)=>({opacity:Math.min(1,n),transform:`translate(${u*(1-t)}px, ${y*(1-t)-Math.sin(Math.PI*t)*x}px)`,clipPath:`inset(0 ${Math.max(0,c(f.width-e.width,0,t**2.2))}px ${Math.max(0,c(f.height-e.height,0,t))}px 0 round 8px)`,backgroundPositionX:`${n}px`})),{duration:n,delay:a,fill:'backwards'})},Object.defineProperty(_e,"Flight",{enumerable:!0,get:function(){return x}});var t,e=r(d[0]),n=r(d[1]),a=(t=n)&&t.__esModule?t:{default:t},o=r(d[2]),s=r(d[3]),l=r(d[4]);const p=Array.from({length:17},(t,e)=>1-(1-e/16)**3.2),h=(t,e)=>Math.min(84,.24*Math.hypot(t,e)),c=(t,e,n)=>t+(e-t)*n;const f=t=>[...t.querySelectorAll('[data-part]')],u=({width:t})=>t>1;function y(t){const e=new Map;for(const n of f(t)){const{x:t,y:a,width:o,height:s}=n.getBoundingClientRect(),l=Number.parseFloat(getComputedStyle(n).fontSize)*(n.offsetWidth?o/n.offsetWidth:1);e.set(n.dataset.part,{x:t,y:a,width:o,height:s,size:l})}return e}class x extends e.Component{root=(0,e.createRef)();slips(){return[...this.root.current.querySelectorAll('[data-slip]')]}getSnapshotBeforeUpdate(t){return t.arrangement===this.props.arrangement||(0,s.prefersStill)()?null:new Map(this.slips().map(t=>[t.dataset.slip,y(t)]))}componentDidUpdate(t,e,n){if(!n)return;const{duration:a=o.motion.move,stagger:s=o.motion.stagger}=this.props,l=this.slips();for(const t of l)for(const e of t.getAnimations({subtree:!0}))'transitionProperty'in e||e.cancel();const x=l.map(y);let w=0;l.forEach((t,e)=>{const o=void 0!==t.dataset.still,y=n.get(t.dataset.slip),M=x[e],$={duration:a,delay:o?0:w++*s,fill:'backwards'},b=(t,e)=>t.animate([{opacity:0},{opacity:0,offset:e},{opacity:1}],$);if(!y)return void b(t,.4);const[S,P]=[y.get('paper'),M.get('paper')],v=o?0:h(S.x-P.x,S.y-P.y);o||(t.style.zIndex=String(l.length-e));for(const e of f(t)){const t=e.dataset.part,[n,a]=[y.get(t),M.get(t)];if(!u(a))continue;if(!n||!u(n)){b(e,.6);continue}const o=n.x-a.x,s=n.y-a.y+('person'===t?n.height-a.height:0),l='title'===t?n.size/a.size:1;e.animate(p.map((e,p)=>{const h=`translate(${o*(1-e)}px, ${s*(1-e)-Math.sin(Math.PI*e)*v}px)`;return'paper'===t?{transform:h,width:`${c(n.width,a.width,e)}px`,height:`${c(n.height,a.height,e)}px`}:{transform:`${h} scale(${c(l,1,e)})`,backgroundPositionX:`${p}px`}}),$)}for(const e of t.querySelectorAll('[data-fades]'))b(e,.7)})}render(){return(0,l.jsx)(a.default,{ref:this.root,style:this.props.style,children:this.props.children})}}},142,[9,56,128,143,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"prefersStill",{enumerable:!0,get:function(){return n}}),e.whenSeen=function(t,n,{share:o=.5,after:s=0,quiet:c=!1}={}){const u=t,f=u.getBoundingClientRect().height||1;let v,h=!1;const l=()=>{clearTimeout(v),h&&(v=setTimeout(()=>{b(),n()},s))},w=new IntersectionObserver(t=>{h=t.at(-1).isIntersecting,l()},{threshold:Math.min(o,.7*window.innerHeight/f)}),b=()=>{clearTimeout(v),w.disconnect(),u.removeEventListener('pointermove',l)};w.observe(u),c&&u.addEventListener('pointermove',l);return b},e.beforePrint=function(n){const o=()=>(0,t.flushSync)(n);return window.addEventListener('beforeprint',o),()=>window.removeEventListener('beforeprint',o)};var t=r(d[0]);const n=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches},143,[11]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Head=function(e){const l=(0,t.c)(16),{of:u,facing:f,lean:h,view:v,style:_,label:y}=e,p=void 0===f?"right":f,H=void 0===h?0:h,b=`head-${u}`,x="left"===p,M=v??(x?"-120 -690 920 1690":"-800 -690 920 1690"),S=x?`rotate(${-H}) scale(-1 1)`:`rotate(${H})`;let $,j,w,k,I;l[0]!==u?($=()=>(0,n.default)(u),l[0]=u,l[1]=$):$=l[1];l[2]!==b||l[3]!==$?(j=(0,s.inHtml)(b,$),l[2]=b,l[3]=$,l[4]=j):j=l[4];l[5]!==j?(w={__html:j},l[5]=j,l[6]=w):w=l[6];l[7]!==b||l[8]!==S||l[9]!==w?(k=(0,o.jsx)("g",{transform:S,"data-html":b,dangerouslySetInnerHTML:w,suppressHydrationWarning:!0}),l[7]=b,l[8]=S,l[9]=w,l[10]=k):k=l[10];l[11]!==y||l[12]!==_||l[13]!==M||l[14]!==k?(I=c(M,_,y,{children:k}),l[11]=y,l[12]=_,l[13]=M,l[14]=k,l[15]=I):I=l[15];return I},_e.SmallHead=function(e){const l=(0,t.c)(7),{of:n,facing:s,style:u,label:f}=e,h=void 0===s?"right":s,v=`#small-${n}`,_="left"===h?"translate(-696 0) scale(-1 1)":void 0;let y,p;l[0]!==v||l[1]!==_?(y=(0,o.jsx)("use",{href:v,transform:_}),l[0]=v,l[1]=_,l[2]=y):y=l[2];l[3]!==f||l[4]!==u||l[5]!==y?(p=c("-748 -652 800 884",u,f,{children:y}),l[3]=f,l[4]=u,l[5]=y,l[6]=p):p=l[6];return p},_e.SmallHeads=function(){const e=(0,t.c)(1);let n;e[0]===Symbol.for("react.memo_cache_sentinel")?(n=(0,l.default)("svg",{"aria-hidden":!0,width:0,height:0,style:{position:"absolute"},children:(0,o.jsx)("defs",{"data-html":"small-heads",dangerouslySetInnerHTML:{__html:(0,s.inHtml)("small-heads",f)},suppressHydrationWarning:!0})}),e[0]=n):n=e[0];return n};var t=r(d[0]);r(d[1]);var l=e(r(d[2])),n=e(r(d[3])),s=r(d[4]),o=r(d[5]);const c=(e,t,n,s)=>(0,l.default)('svg',{viewBox:e,preserveAspectRatio:'xMidYMin slice',style:[{display:'block',flexShrink:0},t],...n?{role:'img','aria-label':n}:{'aria-hidden':!0},...s});const u=['ada','ben','mia'];function f(){return u.map(h).join("")}function h(e){return`<g id="small-${e}">${(0,n.default)(e)}</g>`}},144,[35,145,84,141,138,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {},145,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Heading=function(e){const o=(0,t.c)(9),{children:l,level:u,size:y,id:b,style:h}=e,p=void 0===y?f[u]:y,z="body"===p?c.body:c.said,S="body"!==p&&c[p];let _,v;o[0]!==h||o[1]!==z||o[2]!==S?(_=[c.base,z,S,h],o[0]=h,o[1]=z,o[2]=S,o[3]=_):_=o[3];o[4]!==l||o[5]!==b||o[6]!==u||o[7]!==_?(v=(0,s.jsx)(n.default,{role:"heading","aria-level":u,id:b,style:_,children:l}),o[4]=l,o[5]=b,o[6]=u,o[7]=_,o[8]=v):v=o[8];return v};var t=r(d[0]),o=e(r(d[1])),n=e(r(d[2])),l=r(d[3]),s=r(d[4]);const f={1:'title',2:'title',3:'group',4:'body'};const c=o.default.create({base:{color:l.color.ink,display:'block'},said:{fontFamily:l.font.display,fontVariant:['lining-nums'],fontWeight:'700',letterSpacing:'-0.012em',lineHeight:'1.06'},title:{fontSize:l.textSize.title},group:{fontSize:l.textSize.group},body:{fontFamily:l.font.text,fontSize:l.textSize.body,fontWeight:'600',lineHeight:'1.4'}})},146,[35,89,126,128,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Link=function(e){const n=(0,t.c)(12);let f,_,h;n[0]!==e?(({kind:h,style:_,...f}=e),n[0]=e,n[1]=f,n[2]=_,n[3]=h):(f=n[1],_=n[2],h=n[3]);const k="quiet"===(void 0===h?"text":h)&&o.default.quiet;let y,v,j;n[4]!==k?(y=(0,u.css)(o.default.link,k),n[4]=k,n[5]=y):y=n[5];n[6]!==_||n[7]!==y?(v=[s.link,y,_],n[6]=_,n[7]=y,n[8]=v):v=n[8];n[9]!==f||n[10]!==v?(j=(0,c.jsx)(l.default,{...f,style:v}),n[9]=f,n[10]=v,n[11]=j):j=n[11];return j};var t=r(d[0]),n=e(r(d[1])),l=e(r(d[2])),u=r(d[3]),o=e(r(d[4])),c=r(d[5]);const s=n.default.create({link:{color:'inherit',fontFamily:'inherit',fontSize:'inherit',lineHeight:'inherit'}})},147,[35,89,126,60,148,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "link": "_3PNCeq_link",
    "quiet": "_3PNCeq_quiet"
  }, {
    unstable_styles: {
      "link": {
        "$$css": true,
        "_": "_3PNCeq_link"
      },
      "quiet": {
        "$$css": true,
        "_": "_3PNCeq_quiet"
      }
    }
  }, {});
},148,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Phone=function(e){const u=(0,l.c)(11),{label:f,of:_,children:h,ref:b,style:p}=e,y=_?o.person[_]:"#2a3e6e";let v,j,M,P;u[0]!==y?(v=(0,t.vars)({screen:y}),u[0]=y,u[1]=v):v=u[1];u[2]===Symbol.for("react.memo_cache_sentinel")?(j=(0,t.css)(c.default.phone),u[2]=j):j=u[2];u[3]!==p||u[4]!==v?(M=[v,j,p],u[3]=p,u[4]=v,u[5]=M):M=u[5];u[6]!==h||u[7]!==f||u[8]!==b||u[9]!==M?(P=(0,s.jsx)(n.default,{ref:b,role:"group","aria-label":f,style:M,children:h}),u[6]=h,u[7]=f,u[8]=b,u[9]=M,u[10]=P):P=u[10];return P};var l=r(d[0]),n=e(r(d[1])),t=r(d[2]),o=r(d[3]),c=e(r(d[4])),s=r(d[5])},149,[35,56,60,128,150,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "phone": "XrJD9q_phone"
  }, {
    unstable_styles: {
      "phone": {
        "$$css": true,
        "_": "XrJD9q_phone"
      }
    }
  }, {});
},150,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Picture=function({src:e,alt:t,width:l,height:n,eager:o=!1,style:s}){return(0,u.default)('img',{src:e,alt:t,width:l,height:n,loading:o?'eager':'lazy',decoding:'async',style:[c.picture,s]})};var t=e(r(d[0])),u=e(r(d[1]));const c=t.default.create({picture:{display:'block',height:'auto',maxWidth:'100%'}})},151,[89,84]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Recording=function(e){const h=(0,l.c)(23),{clip:y,label:S,alt:j,style:$}=e,k=`${y}-${(0,o.useLocale)()}`,[w,C]=(0,t.useState)(!1),v=c.default[k];if(!v)return null;let T;h[0]===Symbol.for("react.memo_cache_sentinel")?(T=e=>{e.ctrlKey||e.metaKey||e.shiftKey||(e.preventDefault(),C(!0))},h[0]=T):T=h[0];const K=T,M=`/clips/${k}.mp4`;let N,L,P,R,z,D,E,F,O;h[1]!==M?(N=(0,n.inSite)(M),h[1]=M,h[2]=N):N=h[2];h[3]===Symbol.for("react.memo_cache_sentinel")?(L=(0,u.css)(_.default.link),h[3]=L):L=h[3];h[4]!==$?(P=[L,$],h[4]=$,h[5]=P):P=h[5];h[6]===Symbol.for("react.memo_cache_sentinel")?(R=(0,x.jsx)(s.default,{"aria-hidden":!0,style:(0,u.css)(_.default.sign)}),h[6]=R):R=h[6];h[7]===Symbol.for("react.memo_cache_sentinel")?(z={flexShrink:1},h[7]=z):z=h[7];h[8]!==S?(D=(0,x.jsx)(b.Text,{as:"inline",style:z,children:S}),h[8]=S,h[9]=D):D=h[9];h[10]!==N||h[11]!==P||h[12]!==D?(E=(0,x.jsxs)(f.Link,{href:N,"aria-haspopup":"dialog",onClick:K,style:P,children:[R,D]}),h[10]=N,h[11]=P,h[12]=D,h[13]=E):E=h[13];h[14]!==j||h[15]!==S||h[16]!==k||h[17]!==w||h[18]!==v?(F=w?(0,x.jsx)(p,{name:k,width:v[0],height:v[1],seconds:v[2],label:S,alt:j,onClose:()=>C(!1)}):null,h[14]=j,h[15]=S,h[16]=k,h[17]=w,h[18]=v,h[19]=F):F=h[19];h[20]!==F||h[21]!==E?(O=(0,x.jsxs)(x.Fragment,{children:[E,F]}),h[20]=F,h[21]=E,h[22]=O):O=h[22];return O};var l=r(d[0]),t=r(d[1]),s=e(r(d[2])),n=r(d[3]),c=e(r(d[4])),o=r(d[5]),u=r(d[6]),f=r(d[7]),h=r(d[8]),y=r(d[9]),_=e(r(d[10])),b=r(d[11]),x=r(d[12]);function p(e){const s=(0,l.c)(34),{name:c,width:f,height:p,seconds:S,label:j,alt:$,onClose:k}=e,w=(0,o.useTexts)().day.recording,C=(0,t.useRef)(null),v=`clip-${c}`;let T,K;s[0]===Symbol.for("react.memo_cache_sentinel")?(T=()=>{C.current?.showModal()},K=[],s[0]=T,s[1]=K):(T=s[0],K=s[1]),(0,t.useEffect)(T,K);const M=f/p;let N;s[2]!==M?(N={"--shape":M},s[2]=M,s[3]=N):N=s[3];const L=N;let P,R,z,D,E;s[4]===Symbol.for("react.memo_cache_sentinel")?(P=(0,u.css)(_.default.name),s[4]=P):P=s[4],s[5]!==v||s[6]!==j?(R=(0,x.jsx)(b.Text,{as:"box",id:v,style:P,children:j}),s[5]=v,s[6]=j,s[7]=R):R=s[7],s[8]===Symbol.for("react.memo_cache_sentinel")?(z=()=>C.current?.close(),s[8]=z):z=s[8],s[9]!==w.close?(D=(0,x.jsx)("button",{type:"button",className:_.default.close,"aria-label":w.close,onClick:z}),s[9]=w.close,s[10]=D):D=s[10],s[11]!==R||s[12]!==D?(E=(0,x.jsxs)("div",{className:_.default.bar,children:[R,D]}),s[11]=R,s[12]=D,s[13]=E):E=s[13];const F=`/clips/${c}.webp`;let O,q,A,B,G,H;return s[14]!==F?(O=(0,n.inSite)(F),s[14]=F,s[15]=O):O=s[15],s[16]===Symbol.for("react.memo_cache_sentinel")?(q=(0,h.prefersStill)(),s[16]=q):q=s[16],s[17]!==$||s[18]!==p||s[19]!==c||s[20]!==S||s[21]!==O||s[22]!==f?(A=(0,x.jsx)(y.Player,{name:c,width:f,height:p,seconds:S,alt:$,poster:O,begins:!q}),s[17]=$,s[18]=p,s[19]=c,s[20]=S,s[21]=O,s[22]=f,s[23]=A):A=s[23],s[24]===Symbol.for("react.memo_cache_sentinel")?(B=(0,u.css)(_.default.note),s[24]=B):B=s[24],s[25]!==w.note?(G=(0,x.jsx)(b.Text,{size:"small",soft:!0,style:B,children:w.note}),s[25]=w.note,s[26]=G):G=s[26],s[27]!==v||s[28]!==k||s[29]!==E||s[30]!==A||s[31]!==G||s[32]!==L?(H=(0,x.jsxs)("dialog",{ref:C,className:`on-slip ${_.default.dialog}`,style:L,"aria-labelledby":v,onClose:k,closedby:"any",children:[E,A,G]}),s[27]=v,s[28]=k,s[29]=E,s[30]=A,s[31]=G,s[32]=L,s[33]=H):H=s[33],H}},152,[35,9,56,57,133,58,60,147,143,139,153,137,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "note": "_8q2dgW_note",
    "sign": "_8q2dgW_sign",
    "bar": "_8q2dgW_bar",
    "link": "_8q2dgW_link",
    "dialog": "_8q2dgW_dialog",
    "name": "_8q2dgW_name",
    "close": "_8q2dgW_close"
  }, {
    unstable_styles: {
      "note": {
        "$$css": true,
        "_": "_8q2dgW_note"
      },
      "sign": {
        "$$css": true,
        "_": "_8q2dgW_sign"
      },
      "bar": {
        "$$css": true,
        "_": "_8q2dgW_bar"
      },
      "link": {
        "$$css": true,
        "_": "_8q2dgW_link"
      },
      "dialog": {
        "$$css": true,
        "_": "_8q2dgW_dialog"
      },
      "name": {
        "$$css": true,
        "_": "_8q2dgW_name"
      },
      "close": {
        "$$css": true,
        "_": "_8q2dgW_close"
      }
    }
  }, {});
},153,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Section=function(e){const o=(0,t.c)(17),{children:c,id:p,tone:h,style:y}=e,_=`${p}-title`;let b;o[0]!==h?(b={tone:h},o[0]=h,o[1]=b):b=o[1];const j=`tone-${h}`;let v,w,x,k,z;o[2]!==j?(v=(0,l.css)(s.default.section,j),o[2]=j,o[3]=v):v=o[3];o[4]!==v?(w=[f.section,v],o[4]=v,o[5]=w):w=o[5];o[6]!==y?(x=[f.column,y],o[6]=y,o[7]=x):x=o[7];o[8]!==c||o[9]!==x?(k=(0,u.jsx)(n.default,{style:x,children:c}),o[8]=c,o[9]=x,o[10]=k):k=o[10];o[11]!==p||o[12]!==_||o[13]!==b||o[14]!==w||o[15]!==k?(z=(0,u.jsx)(n.default,{role:"region","aria-labelledby":_,id:p,dataSet:b,style:w,children:k}),o[11]=p,o[12]=_,o[13]=b,o[14]=w,o[15]=k,o[16]=z):z=o[16];return z};var t=r(d[0]),o=e(r(d[1])),n=e(r(d[2])),l=r(d[3]),c=r(d[4]),s=e(r(d[5])),u=r(d[6]);const f=o.default.create({section:{backgroundColor:c.color.sky,paddingBottom:c.space.below,paddingTop:c.space.section},column:{marginHorizontal:'auto',maxWidth:'var(--width-page)',paddingHorizontal:c.space.gutter,width:'100%'}})},154,[35,89,56,60,128,155,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "section": "EwGNXG_section"
  }, {
    unstable_styles: {
      "section": {
        "$$css": true,
        "_": "EwGNXG_section"
      }
    }
  }, {});
},155,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Slip=function(e){const l=(0,t.c)(18),{id:c,tone:f,children:p,role:y,still:_,style:h,paper:S}=e,x=void 0===f?"plain":f;let j,b,T,v;l[0]!==c||l[1]!==_?(j=_?{slip:c,still:""}:{slip:c},l[0]=c,l[1]=_,l[2]=j):j=l[2];l[3]===Symbol.for("react.memo_cache_sentinel")?(b=(0,n.css)(o.default.slip,"on-slip"),l[3]=b):b=l[3];l[4]!==h?(T=[b,h],l[4]=h,l[5]=T):T=l[5];l[6]===Symbol.for("react.memo_cache_sentinel")?(v={part:"paper"},l[6]=v):v=l[6];const M="plain"!==x&&o.default[x];let P,w,z;l[7]!==M?(P=(0,n.css)(o.default.paper,M),l[7]=M,l[8]=P):P=l[8];l[9]!==S||l[10]!==P?(w=(0,u.jsx)(s.default,{dataSet:v,style:[P,S]}),l[9]=S,l[10]=P,l[11]=w):w=l[11];l[12]!==p||l[13]!==y||l[14]!==j||l[15]!==T||l[16]!==w?(z=(0,u.jsxs)(s.default,{role:y,dataSet:j,style:T,children:[w,p]}),l[12]=p,l[13]=y,l[14]=j,l[15]=T,l[16]=w,l[17]=z):z=l[17];return z},_e.SlipTitle=function(e){const l=(0,t.c)(13),{emoji:s,children:c,style:p}=e;let _,h,S,x,j,b,T;l[0]===Symbol.for("react.memo_cache_sentinel")?(_={part:"title"},l[0]=_):_=l[0];l[1]===Symbol.for("react.memo_cache_sentinel")?(h=(0,n.css)(o.default.title),l[1]=h):h=l[1];l[2]!==p?(S=[y.title,h,p],l[2]=p,l[3]=S):S=l[3];l[4]!==s?(x=s?(0,u.jsx)(f.Text,{as:"inline","aria-hidden":!0,style:(0,n.css)(o.default.emoji),children:s}):null,l[4]=s,l[5]=x):x=l[5];l[6]===Symbol.for("react.memo_cache_sentinel")?(j=(0,n.css)(o.default.words),l[6]=j):j=l[6];l[7]!==c?(b=(0,u.jsx)(f.Text,{as:"inline",style:j,children:c}),l[7]=c,l[8]=b):b=l[8];l[9]!==S||l[10]!==x||l[11]!==b?(T=(0,u.jsxs)(f.Text,{as:"box",dataSet:_,style:S,children:[x,b]}),l[9]=S,l[10]=x,l[11]=b,l[12]=T):T=l[12];return T},_e.SlipPerson=function(e){const l=(0,t.c)(14),{person:f,name:y,style:_,nameStyle:h}=e;let S,x,j,b,T,v,M;l[0]===Symbol.for("react.memo_cache_sentinel")?(S={part:"person"},x=(0,n.css)(o.default.person),l[0]=S,l[1]=x):(S=l[0],x=l[1]);l[2]!==_?(j=[x,_],l[2]=_,l[3]=j):j=l[3];l[4]===Symbol.for("react.memo_cache_sentinel")?(b=(0,n.css)(o.default.head),l[4]=b):b=l[4];l[5]!==f?(T=(0,u.jsx)(c.SmallHead,{of:f,style:b}),l[5]=f,l[6]=T):T=l[6];l[7]!==y||l[8]!==h?(v=(0,u.jsx)(p,{style:h,children:y}),l[7]=y,l[8]=h,l[9]=v):v=l[9];l[10]!==j||l[11]!==T||l[12]!==v?(M=(0,u.jsxs)(s.default,{dataSet:S,style:j,children:[T,v]}),l[10]=j,l[11]=T,l[12]=v,l[13]=M):M=l[13];return M},_e.SlipDetail=p;var t=r(d[0]),l=e(r(d[1])),s=e(r(d[2])),n=r(d[3]),c=r(d[4]),o=e(r(d[5])),f=r(d[6]),u=r(d[7]);function p(e){const l=(0,t.c)(6),{children:s,style:n}=e;let c,o,p;return l[0]===Symbol.for("react.memo_cache_sentinel")?(c={fades:""},l[0]=c):c=l[0],l[1]!==n?(o=[y.detail,n],l[1]=n,l[2]=o):o=l[2],l[3]!==s||l[4]!==o?(p=(0,u.jsx)(f.Text,{as:"box",dataSet:c,style:o,children:s}),l[3]=s,l[4]=o,l[5]=p):p=l[5],p}const y=l.default.create({title:{fontWeight:'600'},detail:{fontSize:'1rem'}})},156,[35,89,56,60,144,157,137,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "emoji": "_0dC6wa_emoji",
    "title": "_0dC6wa_title",
    "done": "_0dC6wa_done",
    "words": "_0dC6wa_words",
    "slip": "_0dC6wa_slip",
    "doing": "_0dC6wa_doing",
    "person": "_0dC6wa_person",
    "paper": "_0dC6wa_paper",
    "head": "_0dC6wa_head"
  }, {
    unstable_styles: {
      "emoji": {
        "$$css": true,
        "_": "_0dC6wa_emoji"
      },
      "title": {
        "$$css": true,
        "_": "_0dC6wa_title"
      },
      "done": {
        "$$css": true,
        "_": "_0dC6wa_done"
      },
      "words": {
        "$$css": true,
        "_": "_0dC6wa_words"
      },
      "slip": {
        "$$css": true,
        "_": "_0dC6wa_slip"
      },
      "doing": {
        "$$css": true,
        "_": "_0dC6wa_doing"
      },
      "person": {
        "$$css": true,
        "_": "_0dC6wa_person"
      },
      "paper": {
        "$$css": true,
        "_": "_0dC6wa_paper"
      },
      "head": {
        "$$css": true,
        "_": "_0dC6wa_head"
      }
    }
  }, {});
},157,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Stop=function(e){const p=(0,l.c)(40),{id:y,texts:_,layout:b,small:v,children:w,behind:S,below:M,style:T}=e,$=void 0===b?"beside":b,z=void 0===v?"words":v;let F;p[0]!==y?(F=s.stops.find(e=>e.id===y),p[0]=y,p[1]=F):F=p[1];const{time:H,tone:N,clip:O}=F,{title:P,text:R,more:k,recording:q}=_;let A;p[2]!==O||p[3]!==k||p[4]!==q?(A=k||O&&q?(0,j.jsxs)(t.default,{style:(0,n.css)(x.default.small),children:[k?(0,j.jsx)(c.Fold,{title:k.title,children:k.text}):null,O&&q?(0,j.jsx)(u.Recording,{clip:O,...q}):null]}):null,p[2]=O,p[3]=k,p[4]=q,p[5]=A):A=p[5];const B=A,C="above"===$?x.default.above:x.default.beside,D="flipped"===$&&x.default.flipped;let E,G,I;p[6]!==C||p[7]!==D?(E=(0,n.css)(x.default.stop,C,D),p[6]=C,p[7]=D,p[8]=E):E=p[8];p[9]!==T||p[10]!==E?(G=[E,T],p[9]=T,p[10]=E,p[11]=G):G=p[11];p[12]===Symbol.for("react.memo_cache_sentinel")?(I=(0,n.css)(x.default.words),p[12]=I):I=p[12];const J=`${y}-title`,K=`${H} `;let L,Q,U,V;p[13]!==K||p[14]!==H?(L=(0,j.jsx)("time",{dateTime:H,className:x.default.time,children:K}),p[13]=K,p[14]=H,p[15]=L):L=p[15];p[16]!==J||p[17]!==L||p[18]!==P?(Q=(0,j.jsxs)(o.Heading,{level:2,id:J,children:[L,P]}),p[16]=J,p[17]=L,p[18]=P,p[19]=Q):Q=p[19];p[20]===Symbol.for("react.memo_cache_sentinel")?(U=(0,n.css)(x.default.text),p[20]=U):U=p[20];p[21]!==R?(V=(0,j.jsx)(h.Text,{size:"lead",style:U,children:R}),p[21]=R,p[22]=V):V=p[22];const W="words"===z?B:null;let X,Y;p[23]!==Q||p[24]!==V||p[25]!==W?(X=(0,j.jsxs)(t.default,{style:I,children:[Q,V,W]}),p[23]=Q,p[24]=V,p[25]=W,p[26]=X):X=p[26];p[27]!==w?(Y=w?(0,j.jsx)(t.default,{style:(0,n.css)(x.default.scene),children:w}):null,p[27]=w,p[28]=Y):Y=p[28];const Z="scene"===z?B:null;let ee,le;p[29]!==X||p[30]!==Y||p[31]!==Z||p[32]!==G?(ee=(0,j.jsxs)(t.default,{style:G,children:[X,Y,Z]}),p[29]=X,p[30]=Y,p[31]=Z,p[32]=G,p[33]=ee):ee=p[33];p[34]!==S||p[35]!==M||p[36]!==y||p[37]!==ee||p[38]!==N?(le=(0,j.jsxs)(f.Section,{id:y,tone:N,children:[S,ee,M]}),p[34]=S,p[35]=M,p[36]=y,p[37]=ee,p[38]=N,p[39]=le):le=p[39];return le};var l=r(d[0]),t=e(r(d[1])),s=r(d[2]),n=r(d[3]),c=r(d[4]),o=r(d[5]),u=r(d[6]),f=r(d[7]),x=e(r(d[8])),h=r(d[9]),j=r(d[10])},158,[35,56,159,60,135,146,152,154,160,137,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"stops",{enumerable:!0,get:function(){return t}});const t=[{id:'tips',time:'07:30',tone:'sunrise',clip:'routine'},{id:'together',time:'09:45',tone:'forenoon',clip:'together'},{id:'rooms',time:'11:20',tone:'noon',clip:'phone'},{id:'walk',time:'15:10',tone:'afternoon',clip:'form'},{id:'rain',time:'20:00',tone:'evening',clip:'ask'},{id:'night',time:'23:00',tone:'night',clip:null}]},159,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "flipped": "oe_ihq_flipped",
    "text": "oe_ihq_text",
    "above": "oe_ihq_above",
    "stop": "oe_ihq_stop",
    "beside": "oe_ihq_beside",
    "small": "oe_ihq_small",
    "words": "oe_ihq_words",
    "scene": "oe_ihq_scene",
    "time": "oe_ihq_time"
  }, {
    unstable_styles: {
      "flipped": {
        "$$css": true,
        "_": "oe_ihq_flipped"
      },
      "text": {
        "$$css": true,
        "_": "oe_ihq_text"
      },
      "above": {
        "$$css": true,
        "_": "oe_ihq_above"
      },
      "stop": {
        "$$css": true,
        "_": "oe_ihq_stop"
      },
      "beside": {
        "$$css": true,
        "_": "oe_ihq_beside"
      },
      "small": {
        "$$css": true,
        "_": "oe_ihq_small"
      },
      "words": {
        "$$css": true,
        "_": "oe_ihq_words"
      },
      "scene": {
        "$$css": true,
        "_": "oe_ihq_scene"
      },
      "time": {
        "$$css": true,
        "_": "oe_ihq_time"
      }
    }
  }, {});
},160,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Tick=function(e){const f=(0,t.c)(20),{checked:b,onChange:h,by:_,children:k,label:y,boxRef:x,style:p}=e;let j;f[0]===Symbol.for("react.memo_cache_sentinel")?(j=(0,n.css)(s.default.box),f[0]=j):j=f[0];const v=_?o.person[_]:o.color.ink;let C,M;f[1]!==v?(C=(0,n.vars)({tick:v}),f[1]=v,f[2]=C):C=f[2];f[3]!==C?(M=[j,C],f[3]=C,f[4]=M):M=f[4];const w=!h;let N,O,P;f[5]!==h?(N=e=>h?.(e.target.checked),f[5]=h,f[6]=N):N=f[6];f[7]!==b||f[8]!==y||f[9]!==w||f[10]!==N?(O=(0,u.jsx)("input",{type:"checkbox",className:s.default.input,checked:b,disabled:w,"aria-label":y,onChange:N}),f[7]=b,f[8]=y,f[9]=w,f[10]=N,f[11]=O):O=f[11];f[12]!==x||f[13]!==M||f[14]!==O?(P=(0,u.jsx)(c.default,{ref:x,style:M,children:O},"box"),f[12]=x,f[13]=M,f[14]=O,f[15]=P):P=f[15];const R=P;let S;f[16]!==R||f[17]!==k||f[18]!==p?(S=(0,l.default)("label",{style:[(0,n.css)(s.default.row),p],children:[R,k]}),f[16]=R,f[17]=k,f[18]=p,f[19]=S):S=f[19];return S};var t=r(d[0]),c=e(r(d[1])),l=e(r(d[2])),n=r(d[3]),o=r(d[4]),s=e(r(d[5])),u=r(d[6])},161,[35,56,84,60,128,162,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "row": "SbZuYW_row",
    "input": "SbZuYW_input",
    "box": "SbZuYW_box"
  }, {
    unstable_styles: {
      "row": {
        "$$css": true,
        "_": "SbZuYW_row"
      },
      "input": {
        "$$css": true,
        "_": "SbZuYW_input"
      },
      "box": {
        "$$css": true,
        "_": "SbZuYW_box"
      }
    }
  }, {});
},162,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Topic=function(e){const u=(0,n.c)(13),{title:_,children:x,className:j}=e,p=void 0===j?"":j,y=(0,t.useSyncExternalStore)(f,v,h),N=`${l.default.topic} ${p}`,b=y?-1:void 0;let w,E,M,S,L;u[0]!==_?(w=(0,o.jsx)(c.Heading,{level:3,children:_}),u[0]=_,u[1]=w):w=u[1];u[2]===Symbol.for("react.memo_cache_sentinel")?(E=(0,o.jsx)("span",{className:s.default.sign}),u[2]=E):E=u[2];u[3]!==b||u[4]!==w?(M=(0,o.jsxs)("summary",{className:l.default.head,tabIndex:b,children:[w,E]}),u[3]=b,u[4]=w,u[5]=M):M=u[5];u[6]!==x?(S=(0,o.jsx)("div",{className:l.default.body,children:x}),u[6]=x,u[7]=S):S=u[7];u[8]!==y||u[9]!==N||u[10]!==M||u[11]!==S?(L=(0,o.jsxs)("details",{className:N,open:y,children:[M,S]}),u[8]=y,u[9]=N,u[10]=M,u[11]=S,u[12]=L):L=u[12];return L};var n=r(d[0]),t=r(d[1]),s=e(r(d[2])),c=r(d[3]),l=e(r(d[4])),o=r(d[5]);const u=()=>window.matchMedia('(min-width: 61.25em)'),f=e=>{const n=u();return n.addEventListener('change',e),()=>n.removeEventListener('change',e)};function h(){return!1}function v(){return u().matches}},163,[35,9,136,146,164,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "body": "cCXmoq_body",
    "head": "cCXmoq_head",
    "topic": "cCXmoq_topic"
  }, {
    unstable_styles: {
      "body": {
        "$$css": true,
        "_": "cCXmoq_body"
      },
      "head": {
        "$$css": true,
        "_": "cCXmoq_head"
      },
      "topic": {
        "$$css": true,
        "_": "cCXmoq_topic"
      }
    }
  }, {});
},164,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "column": "KKCTqa_column",
    "title": "KKCTqa_title",
    "more": "KKCTqa_more",
    "people": "KKCTqa_people",
    "head": "KKCTqa_head",
    "imprint": "KKCTqa_imprint",
    "link": "KKCTqa_link",
    "print": "KKCTqa_print",
    "mia": "KKCTqa_mia",
    "links": "KKCTqa_links",
    "ending": "KKCTqa_ending",
    "ben": "KKCTqa_ben",
    "what": "KKCTqa_what",
    "slip": "KKCTqa_slip",
    "person": "KKCTqa_person",
    "place": "KKCTqa_place"
  }, {
    unstable_styles: {
      "column": {
        "$$css": true,
        "_": "KKCTqa_column"
      },
      "title": {
        "$$css": true,
        "_": "KKCTqa_title"
      },
      "more": {
        "$$css": true,
        "_": "KKCTqa_more"
      },
      "people": {
        "$$css": true,
        "_": "KKCTqa_people"
      },
      "head": {
        "$$css": true,
        "_": "KKCTqa_head"
      },
      "imprint": {
        "$$css": true,
        "_": "KKCTqa_imprint"
      },
      "link": {
        "$$css": true,
        "_": "KKCTqa_link"
      },
      "print": {
        "$$css": true,
        "_": "KKCTqa_print"
      },
      "mia": {
        "$$css": true,
        "_": "KKCTqa_mia"
      },
      "links": {
        "$$css": true,
        "_": "KKCTqa_links"
      },
      "ending": {
        "$$css": true,
        "_": "KKCTqa_ending"
      },
      "ben": {
        "$$css": true,
        "_": "KKCTqa_ben"
      },
      "what": {
        "$$css": true,
        "_": "KKCTqa_what"
      },
      "slip": {
        "$$css": true,
        "_": "KKCTqa_slip"
      },
      "person": {
        "$$css": true,
        "_": "KKCTqa_person"
      },
      "place": {
        "$$css": true,
        "_": "KKCTqa_place"
      }
    }
  }, {});
},165,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Functions=function(){const e=(0,n.useTexts)().functions,v=(0,n.useLocale)(),w=(0,t.useRef)(null),_=(0,t.useRef)(null),k=(0,t.useRef)(null),E=(0,t.useRef)(null),[H,M]=(0,t.useState)(''),[L,T]=(0,t.useState)(null),[q,A]=(0,t.useState)(''),[C,F]=(0,t.useState)(!1),I=()=>k.current??=b(_.current),R=()=>{const e=w.current.value.trim(),{groups:t,index:l}=I(),n=(0,y.find)(e,l);M(e),T(n&&{...n,groups:t})},$=()=>{w.current.value='',R()},D=(0,t.useEffectEvent)($),K=(0,t.useEffectEvent)(()=>{w.current.value&&R()});(0,t.useEffect)(()=>(K(),E.current=(0,p.bringToLife)(_.current,F,()=>D()),E.current.stop),[]);const W=L?.hits??[],O=L?.similar?e.found.similar:e.found,P=L?0===W.length?(0,n.fill)(e.nothing.title,{query:H}):1===W.length?O.one:(0,n.fill)(O.other,{count:W.length}):'';return(0,t.useEffect)(()=>{const e=setTimeout(()=>A(P),700);return()=>clearTimeout(e)},[P]),(0,N.jsxs)(u.Section,{id:"functions",tone:"paper",children:[(0,N.jsxs)("div",{className:h.default.top,children:[(0,N.jsx)(u.Heading,{level:2,id:"functions-title",children:e.title}),(0,N.jsxs)("div",{children:[(0,N.jsxs)("form",{role:"search",className:h.default.search,onSubmit:e=>{e.preventDefault(),window.matchMedia('(pointer: coarse)').matches&&w.current.blur()},children:[(0,N.jsx)("label",{htmlFor:"functions-search",className:h.default.label,children:e.search.label}),(0,N.jsxs)("div",{className:h.default.box,children:[(0,N.jsx)("input",{ref:w,id:"functions-search",type:"search",className:h.default.field,placeholder:e.search.example,autoComplete:"off",enterKeyHint:"search",onFocus:I,onInput:R,onKeyDown:e=>{'Escape'===e.key&&$()}}),H?(0,N.jsx)("button",{type:"button",className:h.default.clear,"aria-label":e.search.clear,onClick:()=>{$(),w.current.focus()}}):null]})]}),(0,N.jsxs)("div",{className:h.default.below,children:[(0,N.jsx)("p",{className:h.default.count,hidden:null!==L,"data-html":"functions-count",dangerouslySetInnerHTML:{__html:(0,c.inHtml)('functions-count',()=>(0,x.summary)(e))},suppressHydrationWarning:!0}),W.length>0?(0,N.jsx)("p",{className:h.default.count,children:P}):null,(0,N.jsx)("button",{type:"button",className:`${h.default.toggle} ${h.default.all}`,hidden:null!==L,onClick:()=>E.current?.openAll(!C),children:C?e.showLess:e.showAll})]}),(0,N.jsx)("p",{role:"status",className:"unseen",children:q})]})]}),L&&0===W.length?(0,N.jsxs)("div",{className:h.default.nothing,children:[(0,N.jsx)("p",{className:h.default.name,children:P}),(0,N.jsx)("p",{children:e.nothing.text}),(0,N.jsx)(u.Link,{href:l.links.allFunctions,style:(0,s.css)(h.default.documentation),children:e.nothing.link})]}):null,L&&W.length>0?L.groups.map(t=>{const l=W.filter(({entry:e})=>e.group===t.id);return 0===l.length?null:(0,N.jsxs)("div",{className:h.default.group,children:[(0,N.jsxs)("div",{className:h.default.head,children:[(0,N.jsx)("h3",{className:h.default.name,children:t.title}),(0,N.jsx)("span",{className:h.default.line,children:t.text})]}),(0,N.jsx)("div",{className:h.default.body,children:(0,N.jsx)("dl",{className:h.default.part,children:l.map(({entry:t,title:l,text:n,note:s,word:u})=>(0,N.jsx)(o.Entry,{title:S(t.title,l),text:S(t.text,n),note:t.note?S(t.note,s):null,word:u?[`${e.found.word} `,...S(u.text,u.ranges)]:null,guide:t.guide?{href:t.guide,label:e.guide,about:t.title}:null},t.id))})})]},t.id)}):null,(0,N.jsx)("div",{ref:_,hidden:W.length>0,"data-html":"functions",dangerouslySetInnerHTML:{__html:(0,c.inHtml)('functions',()=>(0,j.default)(v,e,{...h.default,sign:f.default.sign}))},suppressHydrationWarning:!0})]})};var t=r(d[0]),l=r(d[1]),n=r(d[2]),s=r(d[3]),u=r(d[4]),c=r(d[5]),o=r(d[6]),f=e(r(d[7])),h=e(r(d[8])),p=r(d[9]),x=r(d[10]),j=e(x),y=r(d[11]),N=r(d[12]);const v=(e,t)=>e.querySelector(t)?.textContent??'';function b(e){const t=[...e.querySelectorAll('details')],l=t.flatMap(e=>[...e.querySelectorAll('[data-feature]')].map(t=>({id:t.dataset.feature,group:e.dataset.group,title:v(t,'dt'),text:v(t,'dd'),note:v(t,'[data-note]'),guide:t.querySelector('a')?.href??null,words:t.dataset.words.split(', ')})));return{groups:t.map(e=>({id:e.dataset.group,title:v(e,'h3'),text:v(e,'h3 + *')})),index:(0,y.makeIndex)(l)}}function S(e,t){let l=0;return[...t.flatMap(([t,n])=>{const s=e.slice(l,t);return l=n,[s,(0,N.jsx)("mark",{className:h.default.mark,children:e.slice(t,n)},t)]}),e.slice(l)]}},166,[9,117,58,60,61,138,167,136,168,169,141,170,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),_e.Entry=function(e){const t=(0,l.c)(18),{id:u,title:c,text:f,note:o,guide:h,word:x,data:j}=e;let N,_,b,v,y,M;t[0]!==c?(N=(0,n.jsx)("dt",{className:s.default.title,children:c}),t[0]=c,t[1]=N):N=t[1];t[2]!==f?(_=(0,n.jsx)("dd",{className:s.default.text,children:f}),t[2]=f,t[3]=_):_=t[3];t[4]!==x?(b=x?(0,n.jsx)("dd",{className:s.default.note,children:x}):null,t[4]=x,t[5]=b):b=t[5];t[6]!==o?(v=o?(0,n.jsx)("dd",{className:s.default.note,"data-note":!0,children:o}):null,t[6]=o,t[7]=v):v=t[7];t[8]!==h?(y=h?(0,n.jsx)("dd",{className:s.default.guide,children:(0,n.jsx)("a",{href:h.href,"aria-label":`${h.label}: ${h.about}`,children:h.label})}):null,t[8]=h,t[9]=y):y=t[9];t[10]!==j||t[11]!==u||t[12]!==N||t[13]!==_||t[14]!==b||t[15]!==v||t[16]!==y?(M=(0,n.jsxs)("div",{id:u,className:s.default.entry,...j,children:[N,_,b,v,y]}),t[10]=j,t[11]=u,t[12]=N,t[13]=_,t[14]=b,t[15]=v,t[16]=y,t[17]=M):M=t[17];return M};var e,l=r(d[0]),t=r(d[1]),s=(e=t)&&e.__esModule?e:{default:e},n=r(d[2])},167,[35,168,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "nothing": "NNIDSa_nothing",
    "unit": "NNIDSa_unit",
    "count": "NNIDSa_count",
    "body": "NNIDSa_body",
    "field": "NNIDSa_field",
    "mark": "NNIDSa_mark",
    "first": "NNIDSa_first",
    "note": "NNIDSa_note",
    "documentation": "NNIDSa_documentation",
    "head": "NNIDSa_head",
    "search": "NNIDSa_search",
    "below": "NNIDSa_below",
    "group": "NNIDSa_group",
    "line": "NNIDSa_line",
    "name": "NNIDSa_name",
    "close": "NNIDSa_close",
    "text": "NNIDSa_text",
    "guide": "NNIDSa_guide",
    "clear": "NNIDSa_clear",
    "all": "NNIDSa_all",
    "label": "NNIDSa_label",
    "part": "NNIDSa_part",
    "toggle": "NNIDSa_toggle",
    "top": "NNIDSa_top",
    "folds": "NNIDSa_folds",
    "entry": "NNIDSa_entry",
    "box": "NNIDSa_box",
    "title": "NNIDSa_title",
    "place": "NNIDSa_place",
    "sign": "NNIDSa_sign",
    "number": "NNIDSa_number"
  }, {
    unstable_styles: {
      "nothing": {
        "$$css": true,
        "_": "NNIDSa_nothing"
      },
      "unit": {
        "$$css": true,
        "_": "NNIDSa_unit"
      },
      "count": {
        "$$css": true,
        "_": "NNIDSa_count"
      },
      "body": {
        "$$css": true,
        "_": "NNIDSa_body"
      },
      "field": {
        "$$css": true,
        "_": "NNIDSa_field"
      },
      "mark": {
        "$$css": true,
        "_": "NNIDSa_mark"
      },
      "first": {
        "$$css": true,
        "_": "NNIDSa_first"
      },
      "note": {
        "$$css": true,
        "_": "NNIDSa_note"
      },
      "documentation": {
        "$$css": true,
        "_": "NNIDSa_documentation"
      },
      "head": {
        "$$css": true,
        "_": "NNIDSa_head"
      },
      "search": {
        "$$css": true,
        "_": "NNIDSa_search"
      },
      "below": {
        "$$css": true,
        "_": "NNIDSa_below"
      },
      "group": {
        "$$css": true,
        "_": "NNIDSa_group"
      },
      "line": {
        "$$css": true,
        "_": "NNIDSa_line"
      },
      "name": {
        "$$css": true,
        "_": "NNIDSa_name"
      },
      "close": {
        "$$css": true,
        "_": "NNIDSa_close"
      },
      "text": {
        "$$css": true,
        "_": "NNIDSa_text"
      },
      "guide": {
        "$$css": true,
        "_": "NNIDSa_guide"
      },
      "clear": {
        "$$css": true,
        "_": "NNIDSa_clear"
      },
      "all": {
        "$$css": true,
        "_": "NNIDSa_all"
      },
      "label": {
        "$$css": true,
        "_": "NNIDSa_label"
      },
      "part": {
        "$$css": true,
        "_": "NNIDSa_part"
      },
      "toggle": {
        "$$css": true,
        "_": "NNIDSa_toggle"
      },
      "top": {
        "$$css": true,
        "_": "NNIDSa_top"
      },
      "folds": {
        "$$css": true,
        "_": "NNIDSa_folds"
      },
      "entry": {
        "$$css": true,
        "_": "NNIDSa_entry"
      },
      "box": {
        "$$css": true,
        "_": "NNIDSa_box"
      },
      "title": {
        "$$css": true,
        "_": "NNIDSa_title"
      },
      "place": {
        "$$css": true,
        "_": "NNIDSa_place"
      },
      "sign": {
        "$$css": true,
        "_": "NNIDSa_sign"
      },
      "number": {
        "$$css": true,
        "_": "NNIDSa_number"
      }
    }
  }, {});
},168,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.bringToLife=function(l,u,h){const f=[...l.querySelectorAll('details')],p=new Map,v=(n,o,s,c)=>{const l=Math.max(window.innerHeight-n.getBoundingClientRect().top,0),[u,h]=[Math.min(o,Math.max(l,s)),Math.min(s,Math.max(l,o))],f=Math.min(260+Math.abs(h-u)/4,520),v=n.animate([{height:`${u}px`},{height:`${h}px`}],{duration:f,easing:t.motion.easeOut}),w=()=>{p.delete(n)&&(v.cancel(),n.style.overflow='',c?.())};n.style.overflow='clip',p.set(n,w),v.onfinish=w},w=(t,l=!1)=>{p.get(t)?.();const u=!t.open,h=t.offsetHeight,f=o(()=>l?t.getBoundingClientRect().bottom:s(t).getBoundingClientRect().top,()=>t.open=u);if(l&&s(t).focus({preventScroll:!0}),Math.abs(f)<.5&&!(0,n.prefersStill)()){const n=t.offsetHeight;u?v(t,h,n):(t.open=!0,v(t,h,n,()=>t.open=!1))}const w=u?c(t):location.hash===c(t)?'#functions':null;w&&history.replaceState(history.state,'',w)},y=t=>{const n=t.target,o=n.closest('summary'),s=n.closest('button'),c=(o??s)?.closest('details');c&&(t.preventDefault(),w(c,null!==s))},M=()=>{const t=document.getElementById(location.hash.slice(1)),n=t?.closest('details');if(!n||!f.includes(n))return;const o=n.open&&!l.hidden;h(),n.open=!0,o||requestAnimationFrame(()=>t.scrollIntoView())},b=()=>u(f.every(t=>t.open));return l.addEventListener('click',y),l.addEventListener('toggle',b,!0),window.addEventListener('hashchange',M),M(),b(),{openAll:t=>{for(const t of p.values())t();for(const n of f)n.open=t},stop:()=>{l.removeEventListener('click',y),l.removeEventListener('toggle',b,!0),window.removeEventListener('hashchange',M)}}};var t=r(d[0]),n=r(d[1]);function o(t,n){const{style:o}=document.documentElement;o.overflowAnchor='none';const s=t();n();const c=t()-s;return Math.abs(c)>.5&&window.scrollBy({top:c,behavior:'instant'}),requestAnimationFrame(()=>requestAnimationFrame(()=>o.overflowAnchor='')),c}const s=t=>t.querySelector('summary'),c=t=>`#functions-${t.dataset.group}`},169,[128,143]);
__d(function(g,r,_i,_a,m,e,d){"use strict";function t(t){let n='';const o=[],l=[],i=new Set([0]);for(let s=0;s<t.length;s++){if('\u2060'===t[s])continue;const a=t.charAt(s).toLowerCase().replace('\xdf','ss').normalize('NFD').replace(/[\u0300-\u036F]/g,'');for(const t of a)if('-'===t&&/[\p{L}\p{N}]$/u.test(n))i.add(n.length);else if('e'===t&&/[aou]$/.test(n))l[l.length-1]=s+1;else{const a=/[\p{L}\p{N}]/u.test(t);a||i.add(n.length),n+=a?t:' ',a||i.add(n.length),o.push(s),l.push(s+1)}}return i.add(n.length),{letters:n,from:o,to:l,edges:i}}Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"makeIndex",{enumerable:!0,get:function(){return f}}),e.find=function(o,l){const i=t(o.normalize('NFC')).letters.split(' ').filter(Boolean);if(i.join('').length<2)return null;const s=i.filter(t=>!n.has(t)),a=[...new Set(s.length>0?s:i)].map(t=>{const n=h(t),o=n.findIndex(n=>l.some(o=>u(n,t,o)));return{word:t,look:n[Math.max(o,0)],similar:o>0&&t.length>3}}),f=l.map(t=>({one:t,fits:a.filter(({look:n,word:o})=>u(n,o,t))})),p=Math.max(...f.map(({fits:t})=>t.length));if(0===p)return{hits:[],similar:!1};return{hits:f.filter(({fits:t})=>t.length===p).map(({one:t,fits:n})=>{const o=t=>c(n.flatMap(({look:n,word:o})=>n(o,t)).map(([n,o])=>[t.from[n],t.to[o-1]])),l=n.filter(({look:n,word:o})=>![t.title,t.text,t.note].some(t=>n(o,t).length>0)),i=t.words.findIndex(t=>l.some(({look:n,word:o})=>n(o,t).length>0));return{entry:t.entry,title:o(t.title),text:o(t.text),note:o(t.note),word:i<0?null:{text:t.entry.words[i],ranges:o(t.words[i])}}}).toSorted((t,n)=>Number(n.title.length>0)-Number(t.title.length>0)),similar:p<a.length||a.some(({similar:t})=>t)}};const n=new Set("ich mir mich mein meine meinen du dir dich wie was wo wann kann man ein eine einen einem einer der die das den dem des und oder mit fur von vom zu zum im in am an auf aus ist sind es gibt geht i my me a an the and or to of in on for with from how what where when can do dos is are it you your".split(' ')),o=(t,{letters:n})=>{const o=[];for(let l=n.indexOf(t);l>=0;l=n.indexOf(t,l+t.length))o.push([l,l+t.length]);return o},l=(t,n)=>o(t,n).filter(([t,o])=>n.edges.has(t)&&n.edges.has(o)),i=(t,n)=>o(t,n).filter(([t])=>n.edges.has(t));function s(t,n){let o=[],l=Array.from({length:n.length+1},(t,n)=>n);for(let i=1;i<=t.length;i++){const s=[i];for(let a=1;a<=n.length;a++){const h=t[i-1]===n[a-1];let f=Math.min(l[a]+1,s[a-1]+1,l[a-1]+(h?0:1));i>1&&a>1&&t[i-1]===n[a-2]&&t[i-2]===n[a-1]&&(f=Math.min(f,o[a-2]+1)),s.push(f)}[o,l]=[l,s]}return Math.min(...l)}const a=t=>(n,{letters:o,edges:l})=>{const i=[...l];return i.flatMap((l,a)=>{const[h=""]=o.slice(l,l+n.length+t).split(' ');return h.length<n.length-t||n.length<6&&h[0]!==n[0]?[]:s(n,h)===t?[[l,i[a+1]??o.length]]:[]})},h=t=>t.length<=3?[l,i]:4===t.length?[o]:t.length<8?[o,a(1)]:[o,a(1),a(2)],f=n=>n.map(n=>({entry:n,title:t(n.title),text:t(n.text),note:t(n.note),words:n.words.map(t)})),u=(t,n,{title:o,text:l,note:i,words:s})=>[o,l,i,...s].some(o=>t(n,o).length>0);function c(t){const n=[];for(const[o,l]of t.toSorted((t,n)=>t[0]-n[0])){const t=n.at(-1);t&&o<=t[1]?t[1]=Math.max(t[1],l):n.push([o,l])}return n}},170,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Moving=function(){const e=(0,t.useTexts)().moving,j=(0,t.useLocale)(),{[j]:p,...v}=x;return(0,u.jsx)(c.Section,{id:"moving",tone:"forenoon",children:(0,u.jsxs)(s.default,{style:(0,n.css)(f.default.scene),children:[(0,u.jsxs)(s.default,{style:(0,n.css)(f.default.words),children:[(0,u.jsx)(c.Heading,{level:2,id:"moving-title",children:e.title}),(0,u.jsx)(c.Text,{size:"lead",style:(0,n.css)(f.default.text),children:e.text})]}),(0,u.jsxs)(s.default,{style:(0,n.css)(f.default.mia),children:[(0,u.jsx)(s.default,{role:"list","aria-label":e.files.label,style:(0,n.css)(f.default.stack),children:o.map(s=>(0,u.jsxs)(c.Slip,{id:`file-${s}`,role:"listitem",style:(0,n.css)(f.default.slip),paper:(0,n.css)(f.default.paper),children:[(0,u.jsx)(c.SlipTitle,{style:(0,n.css)(f.default.name),children:e.files[s].name}),(0,u.jsx)(c.SlipDetail,{style:(0,n.css)(f.default.becomes),children:e.files[s].becomes})]},s))}),(0,u.jsx)(c.Head,{of:"mia",view:"-770 -562 860 1100",style:(0,n.css)(f.default.head)})]}),(0,u.jsxs)(s.default,{style:(0,n.css)(f.default.parts,'on-slip'),children:[(0,u.jsxs)(c.Topic,{title:e.devices.title,className:f.default.devices,children:[(0,u.jsx)("dl",{className:f.default.list,children:h.map(s=>(0,u.jsxs)("div",{className:f.default.device,children:[(0,u.jsx)("dt",{children:e.devices[s].title}),(0,u.jsx)("dd",{children:e.devices[s].text})]},s))}),(0,u.jsxs)(s.default,{style:(0,n.css)(f.default.apps),children:[(0,u.jsx)(c.Link,{href:l.links.apps,style:(0,n.css)(f.default.link),children:e.devices.link}),(0,u.jsxs)(c.Fold,{title:e.devices.choose.title,children:[(0,u.jsx)("dl",{className:f.default.files,children:Object.entries(e.devices.choose.files).map(([e,{system:s,file:l}])=>(0,u.jsxs)("div",{className:f.default.file,children:[(0,u.jsx)("dt",{children:s}),(0,u.jsx)("dd",{children:l})]},e))}),(0,u.jsx)(c.Text,{size:"small",soft:!0,style:(0,n.css)(f.default.unsigned),children:e.devices.choose.text}),(0,u.jsx)(c.Text,{size:"small",soft:!0,style:(0,n.css)(f.default.unsigned),children:e.devices.choose.iphone}),(0,u.jsx)(c.Link,{href:l.links.onTheIphone,style:(0,n.css)(f.default.link,f.default.steps),children:e.devices.choose.link})]})]})]}),(0,u.jsxs)(c.Topic,{title:e.bring.title,children:[(0,u.jsx)(c.Text,{style:(0,n.css)(f.default.line),children:e.bring.text}),(0,u.jsx)(c.Text,{style:(0,n.css)(f.default.line),children:e.bring.out}),(0,u.jsx)(c.Link,{href:l.links.importing,style:(0,n.css)(f.default.link,f.default.after),children:e.bring.link})]}),(0,u.jsxs)(c.Topic,{title:e.languages.title,children:[(0,u.jsx)(c.Text,{style:(0,n.css)(f.default.line),children:e.languages.text}),(0,u.jsx)("ul",{className:f.default.languages,children:[[j,p],...Object.entries(v)].map(([e,s])=>(0,u.jsx)("li",{lang:e,children:s},e))})]})]})]})})};var s=e(r(d[0])),l=r(d[1]),t=r(d[2]),n=r(d[3]),c=r(d[4]),f=e(r(d[5])),u=r(d[6]);const o=['notion','archive','document','tables','recipes'],h=['browser','computer','android','iphone'],x={en:'English',de:'Deutsch',fr:'Fran\xe7ais',es:'Espa\xf1ol',it:'Italiano',tr:'T\xfcrk\xe7e',ar:'\u0627\u0644\u0639\u0631\u0628\u064a\u0629'}},171,[56,117,58,60,61,172,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "name": "RQD47W_name",
    "head": "RQD47W_head",
    "becomes": "RQD47W_becomes",
    "after": "RQD47W_after",
    "apps": "RQD47W_apps",
    "steps": "RQD47W_steps",
    "languages": "RQD47W_languages",
    "scene": "RQD47W_scene",
    "slip": "RQD47W_slip",
    "mia": "RQD47W_mia",
    "list": "RQD47W_list",
    "file": "RQD47W_file",
    "device": "RQD47W_device",
    "stack": "RQD47W_stack",
    "paper": "RQD47W_paper",
    "line": "RQD47W_line",
    "link": "RQD47W_link",
    "files": "RQD47W_files",
    "unsigned": "RQD47W_unsigned",
    "devices": "RQD47W_devices",
    "words": "RQD47W_words",
    "text": "RQD47W_text",
    "parts": "RQD47W_parts"
  }, {
    unstable_styles: {
      "name": {
        "$$css": true,
        "_": "RQD47W_name"
      },
      "head": {
        "$$css": true,
        "_": "RQD47W_head"
      },
      "becomes": {
        "$$css": true,
        "_": "RQD47W_becomes"
      },
      "after": {
        "$$css": true,
        "_": "RQD47W_after"
      },
      "apps": {
        "$$css": true,
        "_": "RQD47W_apps"
      },
      "steps": {
        "$$css": true,
        "_": "RQD47W_steps"
      },
      "languages": {
        "$$css": true,
        "_": "RQD47W_languages"
      },
      "scene": {
        "$$css": true,
        "_": "RQD47W_scene"
      },
      "slip": {
        "$$css": true,
        "_": "RQD47W_slip"
      },
      "mia": {
        "$$css": true,
        "_": "RQD47W_mia"
      },
      "list": {
        "$$css": true,
        "_": "RQD47W_list"
      },
      "file": {
        "$$css": true,
        "_": "RQD47W_file"
      },
      "device": {
        "$$css": true,
        "_": "RQD47W_device"
      },
      "stack": {
        "$$css": true,
        "_": "RQD47W_stack"
      },
      "paper": {
        "$$css": true,
        "_": "RQD47W_paper"
      },
      "line": {
        "$$css": true,
        "_": "RQD47W_line"
      },
      "link": {
        "$$css": true,
        "_": "RQD47W_link"
      },
      "files": {
        "$$css": true,
        "_": "RQD47W_files"
      },
      "unsigned": {
        "$$css": true,
        "_": "RQD47W_unsigned"
      },
      "devices": {
        "$$css": true,
        "_": "RQD47W_devices"
      },
      "words": {
        "$$css": true,
        "_": "RQD47W_words"
      },
      "text": {
        "$$css": true,
        "_": "RQD47W_text"
      },
      "parts": {
        "$$css": true,
        "_": "RQD47W_parts"
      }
    }
  }, {});
},172,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Night=function(){const e=(0,t.c)(19),x=(0,l.useTexts)().night;let _,j,y,b,v,S,p,N,H,M,T;e[0]!==x.text||e[1]!==x.title?(_={title:x.title,text:x.text},e[0]=x.text,e[1]=x.title,e[2]=_):_=e[2];e[3]===Symbol.for("react.memo_cache_sentinel")?(j=(0,c.css)(f.default.night),e[3]=j):j=e[3];e[4]===Symbol.for("react.memo_cache_sentinel")?(y=(0,c.css)(f.default.land),e[4]=y):y=e[4];e[5]===Symbol.for("react.memo_cache_sentinel")?(b=(0,u.jsx)(n.Head,{of:"ada-asleep",lean:-90,view:"0 0 100 100",style:(0,c.css)(f.default.ada)}),e[5]=b):b=e[5];e[6]===Symbol.for("react.memo_cache_sentinel")?(v=(0,c.css)(f.default.hill),S=(0,u.jsx)(o.House,{}),e[6]=v,e[7]=S):(v=e[6],S=e[7]);e[8]===Symbol.for("react.memo_cache_sentinel")?(p=(0,c.css)(f.default.server),e[8]=p):p=e[8];e[9]!==x.server?(N=(0,u.jsxs)(s.default,{"aria-hidden":!0,style:y,children:[b,(0,u.jsxs)(s.default,{style:v,children:[S,(0,u.jsx)(n.Text,{as:"box",size:"small",style:p,children:x.server})]})]}),e[9]=x.server,e[10]=N):N=e[10];e[11]!==x.facts?(H=h.map(e=>(0,u.jsxs)("div",{children:[(0,u.jsx)("dt",{className:f.default.name,children:x.facts[e].title}),(0,u.jsx)("dd",{className:f.default.about,children:x.facts[e].text})]},e)),e[11]=x.facts,e[12]=H):H=e[12];e[13]!==H?(M=(0,u.jsx)("dl",{className:f.default.facts,children:H}),e[13]=H,e[14]=M):M=e[14];e[15]!==_||e[16]!==N||e[17]!==M?(T=(0,u.jsx)(n.Stop,{id:"night",texts:_,style:j,behind:N,children:M}),e[15]=_,e[16]=N,e[17]=M,e[18]=T):T=e[18];return T};var t=r(d[0]),s=e(r(d[1])),l=r(d[2]),c=r(d[3]),n=r(d[4]),o=r(d[5]),f=e(r(d[6])),u=r(d[7]);const h=['folder','backups','offline']},173,[35,56,58,60,61,174,175,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";Object.defineProperty(_e,'__esModule',{value:!0}),_e.House=function(){const e=(0,l.c)(1);let t;e[0]===Symbol.for("react.memo_cache_sentinel")?(t=(0,f.jsxs)("svg",{className:s.default.house,viewBox:"0 0 1440 400","aria-hidden":!0,children:[(0,f.jsx)("path",{fill:"#0e6f72",d:"M850,400C880,336 960,300 1060,276C1180,248 1240,176 1370,160C1500,146 1700,190 2400,180L4000,180V400Z"}),(0,f.jsx)("path",{fill:"#2c8a7e",d:"M1150,284H1206L1178,322H1118Z"}),(0,f.jsx)("path",{fill:"#f6cf72",d:"M1194,178H1244V226H1194Z"}),(0,f.jsx)("path",{fill:"#1d3463",d:"M1264,178H1306V226H1264Z"}),(0,f.jsx)("rect",{x:"1202",y:"209",width:"34",height:"17",rx:"3",fill:"#08142f"}),(0,f.jsx)("path",{fill:"none",stroke:"#f6cf72",strokeWidth:"2",strokeLinecap:"round",d:"M1208,217.5h9"}),(0,f.jsx)("circle",{className:s.default.lamp,cx:"1229",cy:"217.5",r:"2.8",fill:"#8ff0ea"}),(0,f.jsx)("path",{fill:"#08142f",fillRule:"evenodd",d:"M1158,170L1250,96L1282,122V104H1302V138L1342,170H1328V262H1172V170ZM1194,178V226H1244V178ZM1264,178V226H1306V178Z"})]}),e[0]=t):t=e[0];return t};var e,l=r(d[0]),t=r(d[1]),s=(e=t)&&e.__esModule?e:{default:e},f=r(d[2])},174,[35,175,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "awake": "ofZWtW_awake",
    "land": "ofZWtW_land",
    "lamp": "ofZWtW_lamp",
    "facts": "ofZWtW_facts",
    "server": "ofZWtW_server",
    "name": "ofZWtW_name",
    "hill": "ofZWtW_hill",
    "about": "ofZWtW_about",
    "ada": "ofZWtW_ada",
    "house": "ofZWtW_house",
    "night": "ofZWtW_night"
  }, {
    unstable_styles: {
      "awake": {
        "$$css": true,
        "_": "ofZWtW_awake"
      },
      "land": {
        "$$css": true,
        "_": "ofZWtW_land"
      },
      "lamp": {
        "$$css": true,
        "_": "ofZWtW_lamp"
      },
      "facts": {
        "$$css": true,
        "_": "ofZWtW_facts"
      },
      "server": {
        "$$css": true,
        "_": "ofZWtW_server"
      },
      "name": {
        "$$css": true,
        "_": "ofZWtW_name"
      },
      "hill": {
        "$$css": true,
        "_": "ofZWtW_hill"
      },
      "about": {
        "$$css": true,
        "_": "ofZWtW_about"
      },
      "ada": {
        "$$css": true,
        "_": "ofZWtW_ada"
      },
      "house": {
        "$$css": true,
        "_": "ofZWtW_house"
      },
      "night": {
        "$$css": true,
        "_": "ofZWtW_night"
      }
    }
  }, {});
},175,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Opening=function(){const e=(0,t.c)(32),y=(0,s.useTexts)().opening;let _,h,x,b,j,p,S,v,T,k,H,M,O,B,L,P,W,$,q;e[0]===Symbol.for("react.memo_cache_sentinel")?(_={tone:"morning"},h=(0,n.css)(o.default.opening,"tone-morning"),e[0]=_,e[1]=h):(_=e[0],h=e[1]);e[2]===Symbol.for("react.memo_cache_sentinel")?(x=(0,n.css)(o.default.column),e[2]=x):x=e[2];e[3]===Symbol.for("react.memo_cache_sentinel")?(b=(0,u.jsx)(c.Head,{of:"ada-plain",style:(0,n.css)(o.default.ada)}),e[3]=b):b=e[3];e[4]===Symbol.for("react.memo_cache_sentinel")?(j=(0,n.css)(o.default.says),e[4]=j):j=e[4];e[5]===Symbol.for("react.memo_cache_sentinel")?(p=(0,n.css)(o.default.title),e[5]=p):p=e[5];if(e[6]!==y.title){let t;e[8]!==y.title.length?(t=(e,t)=>(0,u.jsx)(c.Text,{as:"inline",style:(0,n.css)(o.default.line),children:t<y.title.length-1?`${e} `:e},e),e[8]=y.title.length,e[9]=t):t=e[9],S=y.title.map(t),e[6]=y.title,e[7]=S}else S=e[7];e[10]!==S?(v=(0,u.jsx)(c.Heading,{level:1,id:"opening-title",style:p,children:S}),e[10]=S,e[11]=v):v=e[11];e[12]===Symbol.for("react.memo_cache_sentinel")?(T=(0,n.css)(o.default.text),e[12]=T):T=e[12];e[13]!==y.text?(k=(0,u.jsx)(c.Text,{style:T,children:y.text}),e[13]=y.text,e[14]=k):k=e[14];e[15]===Symbol.for("react.memo_cache_sentinel")?(H=(0,n.css)(o.default.next),e[15]=H):H=e[15];e[16]===Symbol.for("react.memo_cache_sentinel")?(M=(0,n.css)(o.default.start),e[16]=M):M=e[16];e[17]!==y.start?(O=(0,u.jsx)(l.default,{style:M,children:(0,u.jsx)(c.Button,{href:"#start",children:y.start})}),e[17]=y.start,e[18]=O):O=e[18];e[19]===Symbol.for("react.memo_cache_sentinel")?(B=(0,n.css)(o.default.day),e[19]=B):B=e[19];e[20]!==y.day?(L=(0,u.jsx)(c.Link,{href:"#tips",style:B,children:y.day}),e[20]=y.day,e[21]=L):L=e[21];e[22]!==O||e[23]!==L?(P=(0,u.jsxs)(l.default,{style:H,children:[O,L]}),e[22]=O,e[23]=L,e[24]=P):P=e[24];e[25]!==P||e[26]!==v||e[27]!==k?(W=(0,u.jsxs)(l.default,{style:j,children:[v,k,P]}),e[25]=P,e[26]=v,e[27]=k,e[28]=W):W=e[28];e[29]===Symbol.for("react.memo_cache_sentinel")?($=(0,u.jsx)(f.Workspace,{}),e[29]=$):$=e[29];e[30]!==W?(q=(0,u.jsx)(l.default,{role:"region","aria-labelledby":"opening-title",id:"opening",dataSet:_,style:h,children:(0,u.jsxs)(l.default,{style:x,children:[b,W,$]})}),e[30]=W,e[31]=q):q=e[31];return q};var t=r(d[0]),l=e(r(d[1])),s=r(d[2]),n=r(d[3]),c=r(d[4]),o=e(r(d[5])),f=r(d[6]),u=r(d[7])},176,[35,56,58,60,61,177,178,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "opening": "-KoJwG_opening",
    "text": "-KoJwG_text",
    "line": "-KoJwG_line",
    "column": "-KoJwG_column",
    "next": "-KoJwG_next",
    "title": "-KoJwG_title",
    "says": "-KoJwG_says",
    "ada": "-KoJwG_ada",
    "start": "-KoJwG_start",
    "day": "-KoJwG_day"
  }, {
    unstable_styles: {
      "opening": {
        "$$css": true,
        "_": "-KoJwG_opening"
      },
      "text": {
        "$$css": true,
        "_": "-KoJwG_text"
      },
      "line": {
        "$$css": true,
        "_": "-KoJwG_line"
      },
      "column": {
        "$$css": true,
        "_": "-KoJwG_column"
      },
      "next": {
        "$$css": true,
        "_": "-KoJwG_next"
      },
      "title": {
        "$$css": true,
        "_": "-KoJwG_title"
      },
      "says": {
        "$$css": true,
        "_": "-KoJwG_says"
      },
      "ada": {
        "$$css": true,
        "_": "-KoJwG_ada"
      },
      "start": {
        "$$css": true,
        "_": "-KoJwG_start"
      },
      "day": {
        "$$css": true,
        "_": "-KoJwG_day"
      }
    }
  }, {});
},177,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Workspace=function(){const e=(0,t.c)(89),{app:f,plan:w}=(0,n.useTexts)().opening,[v,T]=(0,s.useState)("home"),[k,R]=(0,s.useState)("table"),[E,P]=(0,s.useState)(""),[F,H]=(0,s.useState)(!1),O=(0,s.useRef)(null),q=(0,s.useRef)(null),z=(0,s.useRef)(null);let I;e[0]!==k||e[1]!==w.title||e[2]!==f.back||e[3]!==f.opened||e[4]!==f.shortcuts?(I=()=>{k&&!(0,h.prefersStill)()&&(T(k),P("home"===k?f.back:(0,n.fill)(f.opened,{page:w.title,home:f.shortcuts.home})),R("home"===k?null:"home"))},e[0]=k,e[1]=w.title,e[2]=f.back,e[3]=f.opened,e[4]=f.shortcuts,e[5]=I):I=e[5];const M=(0,s.useEffectEvent)(I);let $,A,L,U,V;e[6]!==k||e[7]!==M?($=()=>{if(k)return(0,h.whenSeen)(O.current,()=>M(),{share:.6,after:"home"===k?6500:9e3,quiet:!0})},e[6]=k,e[7]=M,e[8]=$):$=e[8];e[9]!==k?(A=[k],e[9]=k,e[10]=A):A=e[10];(0,s.useEffect)($,A),e[11]===Symbol.for("react.memo_cache_sentinel")?(L=()=>{const e=setTimeout(()=>H(!0),2500);return()=>clearTimeout(e)},U=[],e[11]=L,e[12]=U):(L=e[11],U=e[12]);(0,s.useEffect)(L,U),e[13]===Symbol.for("react.memo_cache_sentinel")?(V=()=>R(null),e[13]=V):V=e[13];const W=V;let B;e[14]!==w.about||e[15]!==w.shown||e[16]!==w.views||e[17]!==f.shortcuts?(B=e=>{W(),T(e),P("home"===e?f.shortcuts.home:`${(0,n.fill)(w.shown,{view:w.views[e]})}. ${w.about[e]}`)},e[14]=w.about,e[15]=w.shown,e[16]=w.views,e[17]=f.shortcuts,e[18]=B):B=e[18];const C=B;let D;e[19]!==C||e[20]!==v?(D=e=>{"home"===e!=("home"===v)&&(C("home"===e?"home":"table"),j(q.current).scrollIntoView({block:"nearest",behavior:(0,h.prefersStill)()?"auto":"smooth"}))},e[19]=C,e[20]=v,e[21]=D):D=e[21];const G=D,J=f.label;let K,N;e[22]===Symbol.for("react.memo_cache_sentinel")?(K=(0,c.css)(x.default.app),e[22]=K):K=e[22];e[23]===Symbol.for("react.memo_cache_sentinel")?(N=(0,c.css)(x.default.window),e[23]=N):N=e[23];const Q="home"===v?"home":"season";let X,Y,Z,ee,te,se,le,oe,ne;e[24]!==G||e[25]!==Q?(X=(0,p.jsx)(y.Sidebar,{open:Q,onOpen:G}),e[24]=G,e[25]=Q,e[26]=X):X=e[26];e[27]!==F||e[28]!==v?(Y=F?{view:v,arrived:""}:{view:v},e[27]=F,e[28]=v,e[29]=Y):Y=e[29];e[30]===Symbol.for("react.memo_cache_sentinel")?(Z=(0,c.css)(x.default.sheet,"on-slip"),e[30]=Z):Z=e[30];e[31]!==G?(ee=(0,p.jsx)(b.Home,{onOpen:()=>{G("season"),requestAnimationFrame(()=>j(z.current).focus({preventScroll:!0}))}}),e[31]=G,e[32]=ee):ee=e[32];e[33]===Symbol.for("react.memo_cache_sentinel")?(te=(0,c.css)(x.default.page),e[33]=te):te=e[33];e[34]===Symbol.for("react.memo_cache_sentinel")?(se=(0,c.css)(x.default.title),e[34]=se):se=e[34];e[35]===Symbol.for("react.memo_cache_sentinel")?(le=(0,p.jsx)(u.Text,{as:"box","aria-hidden":!0,style:(0,c.css)(x.default.emoji),children:S}),e[35]=le):le=e[35];e[36]===Symbol.for("react.memo_cache_sentinel")?(oe=(0,c.css)(x.default.name),e[36]=oe):oe=e[36];e[37]!==w.title?(ne=(0,p.jsxs)(o.default,{ref:z,tabIndex:-1,style:se,children:[le,(0,p.jsx)(u.Heading,{level:2,id:"plan-title",style:oe,children:w.title})]}),e[37]=w.title,e[38]=ne):ne=e[38];const ce=w.choose;let ae,re,ie,ue,me,de,he,fe,be,ye,xe,pe,Se,je,we,ve,ge,Te,ke,Re,Ee;e[39]===Symbol.for("react.memo_cache_sentinel")?(ae=(0,c.css)(x.default.switch),e[39]=ae):ae=e[39];e[40]!==w.views||e[41]!==C||e[42]!==v?(re=_.views.map(e=>(0,p.jsxs)(l.default,{role:"button","aria-pressed":e===v,onPress:()=>C(e),style:(0,c.css)(x.default.choice),children:[e===v?(0,p.jsx)(u.Slip,{id:"chosen",still:!0,style:(0,c.css)(x.default.thumb)}):null,(0,p.jsx)(u.Text,{as:"box",style:(0,c.css)(x.default.label),children:w.views[e]})]},e)),e[40]=w.views,e[41]=C,e[42]=v,e[43]=re):re=e[43];e[44]!==w.choose||e[45]!==re?(ie=(0,p.jsx)(o.default,{role:"group","aria-label":ce,style:ae,children:re}),e[44]=w.choose,e[45]=re,e[46]=ie):ie=e[46];e[47]!==ne||e[48]!==ie?(ue=(0,p.jsxs)(o.default,{style:te,children:[ne,ie]}),e[47]=ne,e[48]=ie,e[49]=ue):ue=e[49];e[50]===Symbol.for("react.memo_cache_sentinel")?(me=(0,p.jsx)(_.Plan,{}),e[50]=me):me=e[50];e[51]!==Y||e[52]!==ee||e[53]!==ue?(de=(0,p.jsxs)(o.default,{ref:q,dataSet:Y,style:Z,children:[ee,ue,me]}),e[51]=Y,e[52]=ee,e[53]=ue,e[54]=de):de=e[54];e[55]!==X||e[56]!==de||e[57]!==v?(he=(0,p.jsxs)(u.Flight,{arrangement:v,style:N,children:[X,de]}),e[55]=X,e[56]=de,e[57]=v,e[58]=he):he=e[58];e[59]!==v?(fe={view:v},e[59]=v,e[60]=fe):fe=e[60];e[61]===Symbol.for("react.memo_cache_sentinel")?(be=(0,c.css)(x.default.below),e[61]=be):be=e[61];e[62]===Symbol.for("react.memo_cache_sentinel")?(ye=(0,c.css)(x.default.note,x.default.atHome),e[62]=ye):ye=e[62];e[63]!==f.note?(xe=(0,p.jsx)(u.Text,{size:"small",soft:!0,style:ye,children:f.note}),e[63]=f.note,e[64]=xe):xe=e[64];e[65]===Symbol.for("react.memo_cache_sentinel")?(pe=(0,c.css)(x.default.note,x.default.atList),e[65]=pe):pe=e[65];e[66]!==w.note?(Se=(0,p.jsx)(u.Text,{size:"small",soft:!0,style:pe,children:w.note}),e[66]=w.note,e[67]=Se):Se=e[67];e[68]===Symbol.for("react.memo_cache_sentinel")?(je=(0,c.css)(x.default.recordings),e[68]=je):je=e[68];e[69]!==f.recording?(we=(0,p.jsx)(u.Recording,{clip:"whole",...f.recording}),e[69]=f.recording,e[70]=we):we=e[70];e[71]!==w.recording?(ve=(0,p.jsx)(u.Recording,{clip:"views",...w.recording}),e[71]=w.recording,e[72]=ve):ve=e[72];e[73]!==we||e[74]!==ve?(ge=(0,p.jsxs)(o.default,{style:je,children:[we,ve]}),e[73]=we,e[74]=ve,e[75]=ge):ge=e[75];e[76]!==fe||e[77]!==xe||e[78]!==Se||e[79]!==ge?(Te=(0,p.jsxs)(o.default,{dataSet:fe,style:be,children:[xe,Se,ge]}),e[76]=fe,e[77]=xe,e[78]=Se,e[79]=ge,e[80]=Te):Te=e[80];e[81]===Symbol.for("react.memo_cache_sentinel")?(ke=(0,c.css)("unseen"),e[81]=ke):ke=e[81];e[82]!==E?(Re=(0,p.jsx)(u.Text,{as:"box",role:"status",style:ke,children:E}),e[82]=E,e[83]=Re):Re=e[83];e[84]!==f.label||e[85]!==he||e[86]!==Te||e[87]!==Re?(Ee=(0,p.jsxs)(o.default,{ref:O,role:"group","aria-label":J,onFocus:W,onPointerUp:W,style:K,children:[he,Te,Re]}),e[84]=f.label,e[85]=he,e[86]=Te,e[87]=Re,e[88]=Ee):Ee=e[88];return Ee};var t=r(d[0]),s=r(d[1]),l=e(r(d[2])),o=e(r(d[3])),n=r(d[4]),c=r(d[5]),u=r(d[6]),h=r(d[7]),f=r(d[8]),b=r(d[9]),_=r(d[10]),y=r(d[11]),x=e(r(d[12])),p=r(d[13]);const S=f.pages.find(({id:e})=>'season'===e).emoji,j=e=>e},178,[35,9,119,56,58,60,61,143,179,184,190,191,195,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"pages",{enumerable:!0,get:function(){return s}}),Object.defineProperty(e,"emojiOf",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"shortcuts",{enumerable:!0,get:function(){return l}}),Object.defineProperty(e,"numbers",{enumerable:!0,get:function(){return f}}),Object.defineProperty(e,"allRooms",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"allFinds",{enumerable:!0,get:function(){return p}}),Object.defineProperty(e,"events",{enumerable:!0,get:function(){return b}});var t=r(d[0]),n=r(d[1]),o=r(d[2]);const s=[{id:'season',emoji:'\ud83c\udf24\ufe0f'},{id:'rooms',emoji:'\ud83d\udecf\ufe0f',to:'#rooms'},{id:'tips',emoji:'\ud83c\udf9f\ufe0f',to:'#tips'},{id:'party',emoji:r(d[3]).emoji,to:'#together'},{id:'walk',emoji:'\ud83e\udd7e',to:'#walk'},{id:'shopping',emoji:'\ud83d\uded2',to:'#rain'}],u=t=>s.find(n=>n.id===t).emoji,l=[{id:'tasks',to:'#functions-remember'},{id:'routines',to:'#tips'},{id:'graph',to:'#function-link-pages'}],f={days:(Date.parse(t.seasonStart)-Date.parse(t.today))/864e5,rooms:n.all-n.today.filter(({ready:t})=>!t).length},c=n.all,p=o.finds.length,b=[{id:'walk',date:'2027-04-16'},{id:'party',date:'2027-04-17'},{id:'season',date:t.seasonStart}]},179,[180,181,182,183]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"today",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"seasonStart",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"tasks",{enumerable:!0,get:function(){return o}});const t='2027-04-15',n='2027-04-30',o=[{id:'linen',emoji:'\ud83e\uddfa',status:'done',person:'mia',start:'2027-04-01',end:'2027-04-02'},{id:'detectors',emoji:'\ud83e\uddef',status:'done',person:'ben',start:'2027-04-05',end:'2027-04-07'},{id:'boiler',emoji:'\ud83d\udd27',status:'done',person:'ben',start:'2027-04-08',end:'2027-04-09'},{id:'room7',emoji:'\ud83c\udfa8',status:'doing',person:'mia',start:'2027-04-12',end:'2027-04-16'},{id:'breakfast',emoji:'\ud83e\udd50',status:'doing',person:'ada',start:'2027-04-14',end:'2027-04-17'},{id:'photos',emoji:'\ud83d\udcf7',status:'todo',person:'ada',start:'2027-04-19',end:'2027-04-21'},{id:'terrace',emoji:'\ud83e\udeb4',status:'todo',person:'ben',start:'2027-04-22',end:'2027-04-23'},{id:'staff',emoji:'\ud83d\udc4b',status:'todo',person:'ada',start:'2027-04-26',end:'2027-04-28'}]},180,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"all",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"today",{enumerable:!0,get:function(){return o}}),Object.defineProperty(e,"next",{enumerable:!0,get:function(){return n}});const t=14,o=[{room:2,ready:!0},{room:5,ready:!0},{room:7,ready:!1},{room:12,ready:!1},{room:14,ready:!1}],n=12},181,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"finds",{enumerable:!0,get:function(){return t}});const t=[{id:'concert',emoji:'\ud83c\udfbb',kind:'concerts'},{id:'farmers',emoji:'\ud83e\uddc0',kind:'markets'},{id:'blossom',emoji:'\ud83e\udd7e',kind:'walks'},{id:'pottery',emoji:'\ud83c\udffa',kind:'markets'}]},182,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"emoji",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"times",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"writers",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"commentBy",{enumerable:!0,get:function(){return o}});const t='\ud83d\udc90',n=['16:00','17:30'],u=['ada','ben'],o='mia'},183,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Home=function(e){const f=(0,s.c)(143),{onOpen:T}=e,{opening:O,rooms:H,tips:D,together:N,rain:P}=(0,h.useTexts)(),{app:L,plan:$}=O;let q;f[0]!==L.toDos?(q=L.toDos.map(w),f[0]=L.toDos,f[1]=q):q=f[1];const[M,C]=(0,t.useState)(q);let F;f[2]!==$.seasonStart||f[3]!==L.events.party||f[4]!==L.events.walk?(F={walk:L.events.walk,party:L.events.party,season:$.seasonStart},f[2]=$.seasonStart,f[3]=L.events.party,f[4]=L.events.walk,f[5]=F):F=f[5];const R=F;let z,A,B,E,G,I,J,K,Q,U,V,W,X,Y,Z,ee,se,te;f[6]===Symbol.for("react.memo_cache_sentinel")?(z=(0,y.css)(b.default.home),f[6]=z):z=f[6];f[7]===Symbol.for("react.memo_cache_sentinel")?(A=(0,y.css)(b.default.upper),f[7]=A):A=f[7];f[8]===Symbol.for("react.memo_cache_sentinel")?(B=(0,y.css)(b.default.date),f[8]=B):B=f[8];f[9]!==H.date?(E=(0,S.jsx)(x.Text,{as:"box",soft:!0,style:B,children:H.date}),f[9]=H.date,f[10]=E):E=f[10];f[11]===Symbol.for("react.memo_cache_sentinel")?(G=(0,y.css)(b.default.hello),f[11]=G):G=f[11];f[12]!==L.hello?(I=(0,h.fill)(L.hello,{name:o.nameOf.ada}),f[12]=L.hello,f[13]=I):I=f[13];f[14]!==I?(J=(0,S.jsx)(x.Heading,{level:2,style:G,children:I}),f[14]=I,f[15]=J):J=f[15];f[16]!==E||f[17]!==J?(K=(0,S.jsxs)(n.default,{children:[E,J]}),f[16]=E,f[17]=J,f[18]=K):K=f[18];f[19]===Symbol.for("react.memo_cache_sentinel")?(Q=(0,y.css)(b.default.glance),f[19]=Q):Q=f[19];f[20]===Symbol.for("react.memo_cache_sentinel")?(U=(0,y.css)(b.default.numbers),V=["days","rooms"],f[20]=U,f[21]=V):(U=f[20],V=f[21]);f[22]!==L.numbers?(W=(0,S.jsx)(n.default,{role:"list",style:U,children:V.map(e=>(0,S.jsxs)(n.default,{role:"listitem",children:[(0,S.jsx)(x.Text,{as:"box",style:(0,y.css)(b.default.figure),children:_.numbers[e]}),(0,S.jsx)(x.Text,{as:"box",soft:!0,style:(0,y.css)(b.default.what),children:(0,h.fill)(L.numbers[e],{all:_.allRooms})})]},e))}),f[22]=L.numbers,f[23]=W):W=f[23];f[24]===Symbol.for("react.memo_cache_sentinel")?(X=(0,y.css)(b.default.slip,b.default.party,k("together")),f[24]=X):X=f[24];f[25]===Symbol.for("react.memo_cache_sentinel")?(Y=(0,y.css)(b.default.writers),f[25]=Y):Y=f[25];f[26]===Symbol.for("react.memo_cache_sentinel")?(Z=(0,S.jsx)(x.SmallHead,{of:u.writers[0],style:(0,y.css)(b.default.head)}),f[26]=Z):Z=f[26];f[27]===Symbol.for("react.memo_cache_sentinel")?(ee=(0,S.jsxs)(n.default,{"aria-hidden":!0,style:Y,children:[Z,(0,S.jsx)(x.SmallHead,{of:u.writers[1],facing:"left",style:(0,y.css)(b.default.head)})]}),f[27]=ee):ee=f[27];f[28]===Symbol.for("react.memo_cache_sentinel")?(se=(0,y.css)(b.default.slipName),f[28]=se):se=f[28];f[29]===Symbol.for("react.memo_cache_sentinel")?(te=(0,S.jsx)(x.Text,{as:"inline","aria-hidden":!0,style:(0,y.css)(b.default.emoji),children:(0,_.emojiOf)("party")}),f[29]=te):te=f[29];const le=`${L.events.party} `;let ae,ne,oe,ce,re,ie,de,me,fe,he,ue,ye,xe,be,je,pe,Se,ke,ve,we,Te,ge,Oe,He,De,Ne,Pe,Le,$e,qe,Me,Ce,Fe,Re,ze,Ae,Be,Ee,Ge,Ie,Je;f[30]!==le?(ae=(0,S.jsxs)(x.Text,{as:"box",style:se,children:[te,le]}),f[30]=le,f[31]=ae):ae=f[31];f[32]===Symbol.for("react.memo_cache_sentinel")?(ne=(0,y.css)(b.default.line),f[32]=ne):ne=f[32];f[33]!==N.page.rain?(oe=(0,S.jsx)(x.Text,{as:"box",soft:!0,style:ne,children:N.page.rain}),f[33]=N.page.rain,f[34]=oe):oe=f[34];f[35]!==ae||f[36]!==oe?(ce=(0,S.jsxs)(x.Link,{href:"#together",kind:"quiet",style:X,children:[ee,ae,oe]}),f[35]=ae,f[36]=oe,f[37]=ce):ce=f[37];f[38]!==W||f[39]!==ce?(re=(0,S.jsxs)(n.default,{style:Q,children:[W,ce]}),f[38]=W,f[39]=ce,f[40]=re):re=f[40];f[41]===Symbol.for("react.memo_cache_sentinel")?(ie=(0,y.css)(b.default.pair),f[41]=ie):ie=f[41];f[42]===Symbol.for("react.memo_cache_sentinel")?(de=(0,y.css)(b.default.part),f[42]=de):de=f[42];f[43]!==L.shortcuts.tasks?(me=(0,S.jsx)(x.Heading,{level:3,style:de,children:L.shortcuts.tasks}),f[43]=L.shortcuts.tasks,f[44]=me):me=f[44];if(f[45]!==M||f[46]!==L.toDos){let e;f[48]!==M?(e=(e,s)=>(0,S.jsx)(x.Tick,{by:"ada",checked:M[s],onChange:e=>C(M.with(s,e)),style:(0,y.css)(b.default.row),children:(0,S.jsx)(x.Text,{as:"box",style:(0,y.css)(b.default.words,M[s]&&b.default.done),children:e})},e),f[48]=M,f[49]=e):e=f[49],fe=L.toDos.map(e),f[45]=M,f[46]=L.toDos,f[47]=fe}else fe=f[47];f[50]!==me||f[51]!==fe?(he=(0,S.jsxs)(n.default,{children:[me,fe]}),f[50]=me,f[51]=fe,f[52]=he):he=f[52];f[53]===Symbol.for("react.memo_cache_sentinel")?(ue=(0,y.css)(b.default.part),f[53]=ue):ue=f[53];f[54]!==L.events.title?(ye=(0,S.jsx)(x.Heading,{level:3,id:"home-events",style:ue,children:L.events.title}),f[54]=L.events.title,f[55]=ye):ye=f[55];f[56]!==R||f[57]!==$.weekdays||f[58]!==L.events.date?(xe=_.events.map(e=>{const{id:s,date:t}=e,{day:l,weekday:o}=j.days[(0,j.indexOf)(t)];return(0,S.jsxs)(n.default,{role:"listitem",style:(0,y.css)(b.default.row),children:[(0,S.jsx)(x.Text,{as:"box",soft:!0,style:(0,y.css)(b.default.when),children:(0,S.jsx)("time",{dateTime:t,children:(0,h.fill)(L.events.date,{day:l,weekday:$.weekdays[o]})})}),(0,S.jsxs)(x.Text,{as:"box",style:(0,y.css)(b.default.words),children:[(0,S.jsx)(x.Text,{as:"inline","aria-hidden":!0,style:(0,y.css)(b.default.emoji),children:(0,_.emojiOf)(s)}),R[s]]})]},s)}),f[56]=R,f[57]=$.weekdays,f[58]=L.events.date,f[59]=xe):xe=f[59];f[60]!==xe?(be=(0,S.jsx)(n.default,{role:"list","aria-labelledby":"home-events",children:xe}),f[60]=xe,f[61]=be):be=f[61];f[62]!==ye||f[63]!==be?(je=(0,S.jsxs)(n.default,{children:[ye,be]}),f[62]=ye,f[63]=be,f[64]=je):je=f[64];f[65]!==he||f[66]!==je?(pe=(0,S.jsxs)(n.default,{style:ie,children:[he,je]}),f[65]=he,f[66]=je,f[67]=pe):pe=f[67];f[68]!==K||f[69]!==re||f[70]!==pe?(Se=(0,S.jsxs)(n.default,{style:A,children:[K,re,pe]}),f[68]=K,f[69]=re,f[70]=pe,f[71]=Se):Se=f[71];f[72]===Symbol.for("react.memo_cache_sentinel")?(ke=(0,y.css)(b.default.season),f[72]=ke):ke=f[72];f[73]===Symbol.for("react.memo_cache_sentinel")?(ve=(0,y.css)(b.default.top),f[73]=ve):ve=f[73];f[74]===Symbol.for("react.memo_cache_sentinel")?(we=(0,y.css)(b.default.part),f[74]=we):we=f[74];f[75]!==$.title?(Te=(0,S.jsx)(x.Heading,{level:3,style:we,children:$.title}),f[75]=$.title,f[76]=Te):Te=f[76];f[77]!==$.title||f[78]!==L.openPage?(ge=(0,h.fill)(L.openPage,{page:$.title}),f[77]=$.title,f[78]=L.openPage,f[79]=ge):ge=f[79];f[80]===Symbol.for("react.memo_cache_sentinel")?(Oe=(0,y.css)(b.default.open),f[80]=Oe):Oe=f[80];f[81]===Symbol.for("react.memo_cache_sentinel")?(He=(0,y.css)(b.default.openLabel),f[81]=He):He=f[81];f[82]!==L.open?(De=(0,S.jsx)(x.Text,{as:"box",style:He,children:L.open}),f[82]=L.open,f[83]=De):De=f[83];f[84]!==T||f[85]!==ge||f[86]!==De?(Ne=(0,S.jsx)(l.default,{role:"button","aria-label":ge,onPress:T,style:Oe,children:De}),f[84]=T,f[85]=ge,f[86]=De,f[87]=Ne):Ne=f[87];f[88]!==Te||f[89]!==Ne?(Pe=(0,S.jsxs)(n.default,{style:ve,children:[Te,Ne]}),f[88]=Te,f[89]=Ne,f[90]=Pe):Pe=f[90];f[91]===Symbol.for("react.memo_cache_sentinel")?(Le=[(0,y.css)(b.default.ground),(0,y.vars)({all:j.days.length})],$e=[0,1,2,3,4].map(v),f[91]=Le,f[92]=$e):(Le=f[91],$e=f[92]);f[93]===Symbol.for("react.memo_cache_sentinel")?(qe=[(0,y.css)(p.default.mark),(0,y.vars)({from:(0,j.indexOf)(c.today)})],f[93]=qe):qe=f[93];f[94]===Symbol.for("react.memo_cache_sentinel")?(Me=(0,y.css)(b.default.markName),f[94]=Me):Me=f[94];f[95]!==$.today?(Ce=(0,S.jsx)(n.default,{style:qe,children:(0,S.jsx)(x.Text,{as:"box",style:Me,children:$.today})}),f[95]=$.today,f[96]=Ce):Ce=f[96];f[97]===Symbol.for("react.memo_cache_sentinel")?(Fe=[(0,y.css)(p.default.mark,p.default.markOpens),(0,y.vars)({from:(0,j.indexOf)(c.seasonStart)})],f[97]=Fe):Fe=f[97];f[98]===Symbol.for("react.memo_cache_sentinel")?(Re=(0,y.css)(b.default.markName),f[98]=Re):Re=f[98];f[99]!==$.seasonStart?(ze=(0,S.jsx)(n.default,{style:Fe,children:(0,S.jsx)(x.Text,{as:"box",style:Re,children:$.seasonStart})}),f[99]=$.seasonStart,f[100]=ze):ze=f[100];f[101]!==Ce||f[102]!==ze?(Ae=(0,S.jsxs)(n.default,{"aria-hidden":!0,style:Le,children:[$e,Ce,ze]}),f[101]=Ce,f[102]=ze,f[103]=Ae):Ae=f[103];f[104]!==Pe||f[105]!==Ae?(Be=(0,S.jsxs)(n.default,{style:ke,children:[Pe,Ae]}),f[104]=Pe,f[105]=Ae,f[106]=Be):Be=f[106];f[107]===Symbol.for("react.memo_cache_sentinel")?(Ee=(0,y.css)(b.default.news),f[107]=Ee):Ee=f[107];f[108]===Symbol.for("react.memo_cache_sentinel")?(Ge=(0,y.css)(b.default.slip,b.default.tips,k("tips")),f[108]=Ge):Ge=f[108];f[109]===Symbol.for("react.memo_cache_sentinel")?(Ie=(0,S.jsx)(x.Text,{as:"box","aria-hidden":!0,style:(0,y.css)(b.default.sign),children:(0,_.emojiOf)("tips")}),f[109]=Ie):Ie=f[109];f[110]===Symbol.for("react.memo_cache_sentinel")?(Je=(0,y.css)(b.default.slipName),f[110]=Je):Je=f[110];const Ke=`${D.list.title} `;let Qe,Ue,Ve,We,Xe,Ye,Ze,es;f[111]!==Ke?(Qe=(0,S.jsx)(x.Text,{as:"box",style:Je,children:Ke}),f[111]=Ke,f[112]=Qe):Qe=f[112];f[113]===Symbol.for("react.memo_cache_sentinel")?(Ue=(0,y.css)(b.default.line),f[113]=Ue):Ue=f[113];f[114]!==L.newTips?(Ve=(0,h.fill)(L.newTips,{count:_.allFinds}),f[114]=L.newTips,f[115]=Ve):Ve=f[115];f[116]!==Ve?(We=(0,S.jsx)(x.Text,{as:"box",soft:!0,style:Ue,children:Ve}),f[116]=Ve,f[117]=We):We=f[117];f[118]!==Qe||f[119]!==We?(Xe=(0,S.jsxs)(x.Link,{href:"#tips",kind:"quiet",style:Ge,children:[Ie,(0,S.jsxs)(n.default,{children:[Qe,We]})]}),f[118]=Qe,f[119]=We,f[120]=Xe):Xe=f[120];f[121]===Symbol.for("react.memo_cache_sentinel")?(Ye=(0,y.css)(b.default.assistant,k("rain")),f[121]=Ye):Ye=f[121];f[122]===Symbol.for("react.memo_cache_sentinel")?(Ze=(0,y.css)(b.default.bubble),f[122]=Ze):Ze=f[122];f[123]===Symbol.for("react.memo_cache_sentinel")?(es=(0,y.css)(b.default.slipName),f[123]=es):es=f[123];const ss=`${P.assistant} `;let ts,ls,as,ns,os,cs,rs,is,ds;f[124]!==ss?(ts=(0,S.jsx)(x.Text,{as:"box",style:es,children:ss}),f[124]=ss,f[125]=ts):ts=f[125];f[126]===Symbol.for("react.memo_cache_sentinel")?(ls=(0,y.css)(b.default.line,b.default.asks),f[126]=ls):ls=f[126];f[127]!==L.ask?(as=(0,S.jsx)(x.Text,{as:"box",soft:!0,style:ls,children:L.ask}),f[127]=L.ask,f[128]=as):as=f[128];f[129]!==ts||f[130]!==as?(ns=(0,S.jsxs)(n.default,{style:Ze,children:[ts,as]}),f[129]=ts,f[130]=as,f[131]=ns):ns=f[131];f[132]===Symbol.for("react.memo_cache_sentinel")?(os=(0,y.css)(b.default.round),f[132]=os):os=f[132];f[133]===Symbol.for("react.memo_cache_sentinel")?(cs=(0,S.jsx)(n.default,{style:os,children:(0,S.jsx)(x.Head,{of:"bird",facing:"left",view:"-10 -325 640 790",style:(0,y.css)(b.default.bird)})}),f[133]=cs):cs=f[133];f[134]!==ns?(rs=(0,S.jsxs)(x.Link,{href:"#rain",kind:"quiet",style:Ye,children:[ns,cs]}),f[134]=ns,f[135]=rs):rs=f[135];f[136]!==Xe||f[137]!==rs?(is=(0,S.jsxs)(n.default,{style:Ee,children:[Xe,rs]}),f[136]=Xe,f[137]=rs,f[138]=is):is=f[138];f[139]!==Se||f[140]!==Be||f[141]!==is?(ds=(0,S.jsxs)(n.default,{style:z,children:[Se,Be,is]}),f[139]=Se,f[140]=Be,f[141]=is,f[142]=ds):ds=f[142];return ds};var s=r(d[0]),t=r(d[1]),l=e(r(d[2])),n=e(r(d[3])),o=r(d[4]),c=r(d[5]),f=r(d[6]),h=r(d[7]),u=r(d[8]),y=r(d[9]),x=r(d[10]),_=r(d[11]),b=e(r(d[12])),j=r(d[13]),p=e(r(d[14])),S=r(d[15]);const k=e=>`tone-${f.stops.find(s=>s.id===e).tone}`;function v(e){return(0,S.jsx)(n.default,{style:(0,y.css)(p.default.week)},e)}function w(){return!1}},184,[35,9,119,56,185,180,159,58,183,60,61,179,186,187,189,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"nameOf",{enumerable:!0,get:function(){return n}});const n={ada:'Ada',ben:'Ben',mia:'Mia'}},185,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "figure": "SFzeaG_figure",
    "what": "SFzeaG_what",
    "news": "SFzeaG_news",
    "tips": "SFzeaG_tips",
    "writers": "SFzeaG_writers",
    "when": "SFzeaG_when",
    "asks": "SFzeaG_asks",
    "open": "SFzeaG_open",
    "done": "SFzeaG_done",
    "emoji": "SFzeaG_emoji",
    "hello": "SFzeaG_hello",
    "slip": "SFzeaG_slip",
    "sign": "SFzeaG_sign",
    "numbers": "SFzeaG_numbers",
    "bubble": "SFzeaG_bubble",
    "bird": "SFzeaG_bird",
    "words": "SFzeaG_words",
    "row": "SFzeaG_row",
    "slipName": "SFzeaG_slipName",
    "openLabel": "SFzeaG_openLabel",
    "date": "SFzeaG_date",
    "party": "SFzeaG_party",
    "pair": "SFzeaG_pair",
    "head": "SFzeaG_head",
    "ground": "SFzeaG_ground",
    "markName": "SFzeaG_markName",
    "upper": "SFzeaG_upper",
    "season": "SFzeaG_season",
    "part": "SFzeaG_part",
    "home": "SFzeaG_home",
    "glance": "SFzeaG_glance",
    "top": "SFzeaG_top",
    "round": "SFzeaG_round",
    "assistant": "SFzeaG_assistant",
    "line": "SFzeaG_line"
  }, {
    unstable_styles: {
      "figure": {
        "$$css": true,
        "_": "SFzeaG_figure"
      },
      "what": {
        "$$css": true,
        "_": "SFzeaG_what"
      },
      "news": {
        "$$css": true,
        "_": "SFzeaG_news"
      },
      "tips": {
        "$$css": true,
        "_": "SFzeaG_tips"
      },
      "writers": {
        "$$css": true,
        "_": "SFzeaG_writers"
      },
      "when": {
        "$$css": true,
        "_": "SFzeaG_when"
      },
      "asks": {
        "$$css": true,
        "_": "SFzeaG_asks"
      },
      "open": {
        "$$css": true,
        "_": "SFzeaG_open"
      },
      "done": {
        "$$css": true,
        "_": "SFzeaG_done"
      },
      "emoji": {
        "$$css": true,
        "_": "SFzeaG_emoji"
      },
      "hello": {
        "$$css": true,
        "_": "SFzeaG_hello"
      },
      "slip": {
        "$$css": true,
        "_": "SFzeaG_slip"
      },
      "sign": {
        "$$css": true,
        "_": "SFzeaG_sign"
      },
      "numbers": {
        "$$css": true,
        "_": "SFzeaG_numbers"
      },
      "bubble": {
        "$$css": true,
        "_": "SFzeaG_bubble"
      },
      "bird": {
        "$$css": true,
        "_": "SFzeaG_bird"
      },
      "words": {
        "$$css": true,
        "_": "SFzeaG_words"
      },
      "row": {
        "$$css": true,
        "_": "SFzeaG_row"
      },
      "slipName": {
        "$$css": true,
        "_": "SFzeaG_slipName"
      },
      "openLabel": {
        "$$css": true,
        "_": "SFzeaG_openLabel"
      },
      "date": {
        "$$css": true,
        "_": "SFzeaG_date"
      },
      "party": {
        "$$css": true,
        "_": "SFzeaG_party"
      },
      "pair": {
        "$$css": true,
        "_": "SFzeaG_pair"
      },
      "head": {
        "$$css": true,
        "_": "SFzeaG_head"
      },
      "ground": {
        "$$css": true,
        "_": "SFzeaG_ground"
      },
      "markName": {
        "$$css": true,
        "_": "SFzeaG_markName"
      },
      "upper": {
        "$$css": true,
        "_": "SFzeaG_upper"
      },
      "season": {
        "$$css": true,
        "_": "SFzeaG_season"
      },
      "part": {
        "$$css": true,
        "_": "SFzeaG_part"
      },
      "home": {
        "$$css": true,
        "_": "SFzeaG_home"
      },
      "glance": {
        "$$css": true,
        "_": "SFzeaG_glance"
      },
      "top": {
        "$$css": true,
        "_": "SFzeaG_top"
      },
      "round": {
        "$$css": true,
        "_": "SFzeaG_round"
      },
      "assistant": {
        "$$css": true,
        "_": "SFzeaG_assistant"
      },
      "line": {
        "$$css": true,
        "_": "SFzeaG_line"
      }
    }
  }, {});
},186,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"days",{enumerable:!0,get:function(){return u}}),Object.defineProperty(e,"lanes",{enumerable:!0,get:function(){return c}}),Object.defineProperty(e,"places",{enumerable:!0,get:function(){return s}}),Object.defineProperty(e,"indexOf",{enumerable:!0,get:function(){return o}});var n=r(d[0]),t=r(d[1]);const{days:u,lanes:c,places:s,indexOf:o}=(0,n.calendar)(t.tasks,t.seasonStart)},187,[188,180]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.calendar=function(s,l){const c=Math.min(...s.map(({start:t})=>n(t)-o(t))),h=Math.max(...[l,...s.map(({end:t})=>t)].map(t=>n(t)+6-o(t))),f=Array.from({length:h-c+1},(n,o)=>{const s=new Date((c+o)*t);return{date:s.toISOString().slice(0,10),day:s.getUTCDate(),month:s.getUTCMonth()+1,weekday:o%7}}),p=Array.from({length:f.length/7},()=>[]),w=s.map(({start:t,end:o})=>{const s=n(t)-c,l=n(o)-n(t)+1,h=Math.floor(s/7);if(l<1||Math.floor((s+l-1)/7)!==h)throw new Error(`${t} to ${o} is not within one week`);const f=p[h],w=f.findIndex(t=>t<=s),u=-1===w?f.length:w;return f[u]=s+l,{from:s,days:l,week:h,weekday:s%7,lane:u}}),u=p.map(({length:t})=>Math.max(t,1)),y=u.map((t,n)=>u.slice(0,n).reduce((t,n)=>t+n-1,0)),M=w.map(t=>Object.assign(t,{lanesBefore:y[t.week]}));return{days:f,lanes:u,places:M,indexOf:t=>n(t)-c}};const t=864e5,n=n=>Date.parse(n)/t,o=t=>(new Date(t).getUTCDay()+6)%7},188,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "wideName": "EZat3G_wideName",
    "status": "EZat3G_status",
    "markOpens": "EZat3G_markOpens",
    "today": "EZat3G_today",
    "occasion": "EZat3G_occasion",
    "timeline": "EZat3G_timeline",
    "columnName": "EZat3G_columnName",
    "weekday": "EZat3G_weekday",
    "paper": "EZat3G_paper",
    "whoName": "EZat3G_whoName",
    "markName": "EZat3G_markName",
    "task_title": "EZat3G_task_title",
    "monday": "EZat3G_monday",
    "month": "EZat3G_month",
    "mark": "EZat3G_mark",
    "who": "EZat3G_who",
    "week": "EZat3G_week",
    "stage": "EZat3G_stage",
    "said": "EZat3G_said",
    "when": "EZat3G_when",
    "count": "EZat3G_count",
    "shortName": "EZat3G_shortName",
    "calendar": "EZat3G_calendar",
    "ground": "EZat3G_ground",
    "task": "EZat3G_task",
    "board": "EZat3G_board",
    "title": "EZat3G_title",
    "cell": "EZat3G_cell",
    "weekend": "EZat3G_weekend",
    "firstMonth": "EZat3G_firstMonth",
    "late": "EZat3G_late",
    "opens": "EZat3G_opens",
    "date": "EZat3G_date",
    "tasks": "EZat3G_tasks",
    "white": "EZat3G_white"
  }, {
    unstable_styles: {
      "wideName": {
        "$$css": true,
        "_": "EZat3G_wideName"
      },
      "status": {
        "$$css": true,
        "_": "EZat3G_status"
      },
      "markOpens": {
        "$$css": true,
        "_": "EZat3G_markOpens"
      },
      "today": {
        "$$css": true,
        "_": "EZat3G_today"
      },
      "occasion": {
        "$$css": true,
        "_": "EZat3G_occasion"
      },
      "timeline": {
        "$$css": true,
        "_": "EZat3G_timeline"
      },
      "columnName": {
        "$$css": true,
        "_": "EZat3G_columnName"
      },
      "weekday": {
        "$$css": true,
        "_": "EZat3G_weekday"
      },
      "paper": {
        "$$css": true,
        "_": "EZat3G_paper"
      },
      "whoName": {
        "$$css": true,
        "_": "EZat3G_whoName"
      },
      "markName": {
        "$$css": true,
        "_": "EZat3G_markName"
      },
      "task_title": {
        "$$css": true,
        "_": "EZat3G_task_title"
      },
      "monday": {
        "$$css": true,
        "_": "EZat3G_monday"
      },
      "month": {
        "$$css": true,
        "_": "EZat3G_month"
      },
      "mark": {
        "$$css": true,
        "_": "EZat3G_mark"
      },
      "who": {
        "$$css": true,
        "_": "EZat3G_who"
      },
      "week": {
        "$$css": true,
        "_": "EZat3G_week"
      },
      "stage": {
        "$$css": true,
        "_": "EZat3G_stage"
      },
      "said": {
        "$$css": true,
        "_": "EZat3G_said"
      },
      "when": {
        "$$css": true,
        "_": "EZat3G_when"
      },
      "count": {
        "$$css": true,
        "_": "EZat3G_count"
      },
      "shortName": {
        "$$css": true,
        "_": "EZat3G_shortName"
      },
      "calendar": {
        "$$css": true,
        "_": "EZat3G_calendar"
      },
      "ground": {
        "$$css": true,
        "_": "EZat3G_ground"
      },
      "task": {
        "$$css": true,
        "_": "EZat3G_task"
      },
      "board": {
        "$$css": true,
        "_": "EZat3G_board"
      },
      "title": {
        "$$css": true,
        "_": "EZat3G_title"
      },
      "cell": {
        "$$css": true,
        "_": "EZat3G_cell"
      },
      "weekend": {
        "$$css": true,
        "_": "EZat3G_weekend"
      },
      "firstMonth": {
        "$$css": true,
        "_": "EZat3G_firstMonth"
      },
      "late": {
        "$$css": true,
        "_": "EZat3G_late"
      },
      "opens": {
        "$$css": true,
        "_": "EZat3G_opens"
      },
      "date": {
        "$$css": true,
        "_": "EZat3G_date"
      },
      "tasks": {
        "$$css": true,
        "_": "EZat3G_tasks"
      },
      "white": {
        "$$css": true,
        "_": "EZat3G_white"
      }
    }
  }, {});
},189,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),Object.defineProperty(_e,"views",{enumerable:!0,get:function(){return x}}),_e.Plan=function(){const e=(0,t.c)(15),x=(0,o.useTexts)().opening.plan;let j,p,_,w,N,P,$,D;e[0]===Symbol.for("react.memo_cache_sentinel")?(j=[(0,c.css)(y.default.stage),(0,c.vars)({weeks:f.lanes.length,"all-lanes":f.lanes.reduce(k,0),all:f.days.length})],e[0]=j):j=e[0];e[1]!==x?(p=(0,h.jsx)(O,{t:x}),_=(0,h.jsx)(v,{t:x}),w=(0,h.jsx)(M,{t:x}),e[1]=x,e[2]=p,e[3]=_,e[4]=w):(p=e[2],_=e[3],w=e[4]);e[5]===Symbol.for("react.memo_cache_sentinel")?(N=(0,c.css)(y.default.tasks),e[5]=N):N=e[5];e[6]!==x?(P=n.tasks.map((e,t)=>(0,h.jsxs)(u.Slip,{id:e.id,role:"listitem",tone:"todo"===e.status?"plain":e.status,style:[(0,c.css)(y.default.task,"todo"===e.status&&y.default.white,S(f.places[t])&&y.default.late),b(e,t)],paper:(0,c.css)(y.default.paper),children:[(0,h.jsx)(u.SlipTitle,{emoji:e.emoji,style:(0,c.css)(y.default.task_title),children:x.items[e.id]}),(0,h.jsx)(u.SlipDetail,{style:(0,c.css)(y.default.status),children:x.statuses[e.status]}),(0,h.jsx)(u.SlipPerson,{person:e.person,name:l.nameOf[e.person],style:(0,c.css)(y.default.who),nameStyle:(0,c.css)(y.default.whoName)}),(0,h.jsx)(u.SlipDetail,{style:(0,c.css)(y.default.when),children:(0,h.jsx)(T,{of:e,t:x})})]},e.id)),e[6]=x,e[7]=P):P=e[7];e[8]!==P?($=(0,h.jsx)(s.default,{role:"list","aria-labelledby":"plan-title",style:N,children:P}),e[8]=P,e[9]=$):$=e[9];e[10]!==p||e[11]!==_||e[12]!==w||e[13]!==$?(D=(0,h.jsxs)(s.default,{style:j,children:[p,_,w,$]}),e[10]=p,e[11]=_,e[12]=w,e[13]=$,e[14]=D):D=e[14];return D};var t=r(d[0]),s=e(r(d[1])),l=r(d[2]),n=r(d[3]),o=r(d[4]),c=r(d[5]),u=r(d[6]),f=r(d[7]),y=e(r(d[8])),h=r(d[9]);const x=['table','board','calendar','timeline'],j=['todo','doing','done'],p=(0,f.indexOf)(n.today),_=(0,f.indexOf)(n.seasonStart),b=(e,t)=>{const{lanesBefore:s,...l}=f.places[t],o=n.tasks.slice(0,t).filter(({status:t})=>t===e.status).length;return(0,c.vars)({row:t,column:j.indexOf(e.status),card:o,...l,before:s})},S=({from:e})=>e>.38*f.days.length;function k(e,t){return e+t}const w=(e,t)=>e.months[t];function T(e){const s=(0,t.c)(18),{of:l,t:n}=e,{start:x,end:j}=l,p=f.days[(0,f.indexOf)(x)],_=f.days[(0,f.indexOf)(j)];let b,S,k,T,O,v;if(s[0]!==n||s[1]!==p||s[2]!==_){const[e,t]=[p,_],[l,f]=(0,o.fill)(n.dates,{from:e.day,to:t.day}).split("{month}");S=f,v=l.trimEnd(),b=u.Text,T="inline",s[9]===Symbol.for("react.memo_cache_sentinel")?(O=(0,c.css)(y.default.month),s[9]=O):O=s[9],k=w(n,t.month),s[0]=n,s[1]=p,s[2]=_,s[3]=b,s[4]=S,s[5]=k,s[6]=T,s[7]=O,s[8]=v}else b=s[3],S=s[4],k=s[5],T=s[6],O=s[7],v=s[8];const N=` ${k}${S}`;let M,P;return s[10]!==b||s[11]!==T||s[12]!==O||s[13]!==N?(M=(0,h.jsx)(b,{as:T,style:O,children:N}),s[10]=b,s[11]=T,s[12]=O,s[13]=N,s[14]=M):M=s[14],s[15]!==v||s[16]!==M?(P=(0,h.jsxs)(h.Fragment,{children:[v,M]}),s[15]=v,s[16]=M,s[17]=P):P=s[17],P}function O(e){const l=(0,t.c)(5),{t:o}=e;let f,x,p;return l[0]===Symbol.for("react.memo_cache_sentinel")?(f=(0,c.css)(y.default.ground,y.default.board),l[0]=f):f=l[0],l[1]!==o?(x=j.map(e=>(0,h.jsxs)(u.Text,{as:"box",style:(0,c.css)(y.default.columnName),children:[o.statuses[e],(0,h.jsx)(u.Text,{as:"inline",style:(0,c.css)(y.default.count),children:` ${n.tasks.filter(t=>t.status===e).length}`})]},e)),l[1]=o,l[2]=x):x=l[2],l[3]!==x?(p=(0,h.jsx)(s.default,{"aria-hidden":!0,style:f,children:x}),l[3]=x,l[4]=p):p=l[4],p}function v(e){const l=(0,t.c)(11),{t:n}=e;let x;l[0]!==n?(x=e=>{const{day:t,month:s}=e;return(0,o.fill)(n.date,{day:t,month:w(n,s)})},l[0]=n,l[1]=x):x=l[1];const j=x;let b,S,k,T;return l[2]===Symbol.for("react.memo_cache_sentinel")?(b=(0,c.css)(y.default.ground,y.default.calendar),l[2]=b):b=l[2],l[3]!==n.weekdays?(S=n.weekdays.map(N),l[3]=n.weekdays,l[4]=S):S=l[4],l[5]!==j||l[6]!==n?(k=f.days.map((e,t)=>(0,h.jsxs)(s.default,{style:[(0,c.css)(y.default.cell,e.weekday>4&&y.default.weekend,t===p&&y.default.today,t===_&&y.default.opens),(0,c.vars)({lanes:f.lanes[Math.floor(t/7)]})],children:[(0,h.jsxs)(u.Text,{as:"box",style:(0,c.css)(y.default.date),children:[1===e.day?j(e):(0,o.fill)(n.dayOnly,{day:e.day}),0===t?(0,h.jsx)(u.Text,{as:"inline",style:(0,c.css)(y.default.firstMonth),children:` ${w(n,e.month)}`}):null]}),t===_?(0,h.jsxs)(u.Text,{as:"box",style:(0,c.css)(y.default.occasion),children:[(0,h.jsx)(u.Text,{as:"inline",style:(0,c.css)(y.default.wideName),children:n.seasonStart}),(0,h.jsx)(u.Text,{as:"inline",style:(0,c.css)(y.default.shortName),children:n.seasonShort})]}):null]},e.date)),l[5]=j,l[6]=n,l[7]=k):k=l[7],l[8]!==S||l[9]!==k?(T=(0,h.jsxs)(s.default,{"aria-hidden":!0,style:b,children:[S,k]}),l[8]=S,l[9]=k,l[10]=T):T=l[10],T}function N(e){return(0,h.jsx)(u.Text,{as:"box",style:(0,c.css)(y.default.weekday),children:e},e)}function M(e){const l=(0,t.c)(15),{t:n}=e;let x,j,b,S,k,T,O,v,N;return l[0]===Symbol.for("react.memo_cache_sentinel")?(x=[(0,c.css)(y.default.ground,y.default.timeline),(0,c.vars)({all:f.days.length})],l[0]=x):x=l[0],l[1]!==n?(j=f.days.filter(P).map(e=>{const{date:t,day:l,month:f}=e;return(0,h.jsx)(s.default,{style:(0,c.css)(y.default.week),children:(0,h.jsx)(u.Text,{as:"box",style:(0,c.css)(y.default.monday),children:(0,o.fill)(n.date,{day:l,month:w(n,f)})})},t)}),l[1]=n,l[2]=j):j=l[2],l[3]===Symbol.for("react.memo_cache_sentinel")?(b=[(0,c.css)(y.default.mark),(0,c.vars)({from:p})],l[3]=b):b=l[3],l[4]===Symbol.for("react.memo_cache_sentinel")?(S=(0,c.css)(y.default.markName),l[4]=S):S=l[4],l[5]!==n.today?(k=(0,h.jsx)(s.default,{style:b,children:(0,h.jsx)(u.Text,{as:"box",style:S,children:n.today})}),l[5]=n.today,l[6]=k):k=l[6],l[7]===Symbol.for("react.memo_cache_sentinel")?(T=[(0,c.css)(y.default.mark,y.default.markOpens),(0,c.vars)({from:_})],l[7]=T):T=l[7],l[8]===Symbol.for("react.memo_cache_sentinel")?(O=(0,c.css)(y.default.markName),l[8]=O):O=l[8],l[9]!==n.seasonStart?(v=(0,h.jsx)(s.default,{style:T,children:(0,h.jsx)(u.Text,{as:"box",style:O,children:n.seasonStart})}),l[9]=n.seasonStart,l[10]=v):v=l[10],l[11]!==j||l[12]!==k||l[13]!==v?(N=(0,h.jsxs)(s.default,{"aria-hidden":!0,style:x,children:[j,k,v]}),l[11]=j,l[12]=k,l[13]=v,l[14]=N):N=l[14],N}function P(e){const{weekday:t}=e;return 0===t}},190,[35,56,185,180,58,60,61,187,189,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Sidebar=function(e){const s=(0,t.c)(37),{open:x,onOpen:y}=e,{opening:_,rooms:j,tips:S,together:k,walk:v,rain:P}=(0,n.useTexts)(),T=_.app;let w;s[0]!==_.plan.title||s[1]!==P.list.title||s[2]!==j.list.title||s[3]!==S.list.title||s[4]!==k.page.title||s[5]!==v.list.title?(w={season:_.plan.title,rooms:j.list.title,tips:S.list.title,party:k.page.title,walk:v.list.title,shopping:P.list.title},s[0]=_.plan.title,s[1]=P.list.title,s[2]=j.list.title,s[3]=S.list.title,s[4]=k.page.title,s[5]=v.list.title,s[6]=w):w=s[6];const M=w;let O;s[7]!==y||s[8]!==x?(O=e=>({here:x===e,onPress:()=>y(e)}),s[7]=y,s[8]=x,s[9]=O):O=s[9];const q=O,F=T.sidebar;let L,z,A;s[10]===Symbol.for("react.memo_cache_sentinel")?(L=(0,o.css)(f.default.sidebar),s[10]=L):L=s[10];s[11]===Symbol.for("react.memo_cache_sentinel")?(z=(0,o.css)(f.default.list),s[11]=z):z=s[11];s[12]===Symbol.for("react.memo_cache_sentinel")?(A=(0,p.jsx)(h.Sign,{of:"home"}),s[12]=A):A=s[12];const B=T.shortcuts.home;let C,D,E,G,H,I,J,K,N,Q;s[13]!==q?(C=q("home"),s[13]=q,s[14]=C):C=s[14];s[15]!==T.shortcuts.home||s[16]!==C?(D=(0,p.jsx)(b,{sign:A,name:B,...C}),s[15]=T.shortcuts.home,s[16]=C,s[17]=D):D=s[17];s[18]!==T.shortcuts?(E=u.shortcuts.map(e=>{const{id:t,to:s}=e;return(0,p.jsx)(b,{sign:(0,p.jsx)(h.Sign,{of:t}),name:T.shortcuts[t],to:s},t)}),s[18]=T.shortcuts,s[19]=E):E=s[19];s[20]!==E||s[21]!==D?(G=(0,p.jsxs)(l.default,{role:"list",style:z,children:[D,E]}),s[20]=E,s[21]=D,s[22]=G):G=s[22];s[23]===Symbol.for("react.memo_cache_sentinel")?(H=(0,o.css)(f.default.space),s[23]=H):H=s[23];s[24]!==T.space?(I=(0,p.jsx)(c.Text,{as:"box",id:"sidebar-space",style:H,children:T.space}),s[24]=T.space,s[25]=I):I=s[25];s[26]===Symbol.for("react.memo_cache_sentinel")?(J=(0,o.css)(f.default.list),s[26]=J):J=s[26];s[27]!==M||s[28]!==q?(K=u.pages.map(e=>(0,p.jsx)(b,{sign:e.emoji,name:M[e.id],..."to"in e?{to:e.to}:q(e.id)},e.id)),s[27]=M,s[28]=q,s[29]=K):K=s[29];s[30]!==K?(N=(0,p.jsx)(l.default,{role:"list","aria-labelledby":"sidebar-space",style:J,children:K}),s[30]=K,s[31]=N):N=s[31];s[32]!==T.sidebar||s[33]!==G||s[34]!==I||s[35]!==N?(Q=(0,p.jsxs)(l.default,{role:"navigation","aria-label":F,style:L,children:[G,I,N]}),s[32]=T.sidebar,s[33]=G,s[34]=I,s[35]=N,s[36]=Q):Q=s[36];return Q};var t=r(d[0]),s=e(r(d[1])),l=e(r(d[2])),n=r(d[3]),o=r(d[4]),c=r(d[5]),u=r(d[6]),h=r(d[7]),f=e(r(d[8])),p=r(d[9]);function b(e){const n=(0,t.c)(15),{sign:u,name:h,to:b,here:x,onPress:y}=e;let _,j,S,k,v;n[0]===Symbol.for("react.memo_cache_sentinel")?(_=(0,o.css)(f.default.sign),n[0]=_):_=n[0],n[1]!==u?(j=(0,p.jsx)(c.Text,{as:"box","aria-hidden":!0,style:_,children:u}),n[1]=u,n[2]=j):j=n[2],n[3]===Symbol.for("react.memo_cache_sentinel")?(S=(0,o.css)(f.default.name),n[3]=S):S=n[3],n[4]!==h?(k=(0,p.jsx)(c.Text,{as:"box",style:S,children:h}),n[4]=h,n[5]=k):k=n[5],n[6]!==j||n[7]!==k?(v=(0,p.jsxs)(p.Fragment,{children:[j,k]}),n[6]=j,n[7]=k,n[8]=v):v=n[8];const P=v;let T,w;return n[9]===Symbol.for("react.memo_cache_sentinel")?(T=(0,o.css)(f.default.item),n[9]=T):T=n[9],n[10]!==P||n[11]!==x||n[12]!==y||n[13]!==b?(w=(0,p.jsx)(l.default,{role:"listitem",style:T,children:b?(0,p.jsx)(c.Link,{href:b,kind:"quiet",style:(0,o.css)(f.default.entry),children:P}):(0,p.jsxs)(s.default,{role:"button","aria-current":x?"page":void 0,onPress:y,style:(0,o.css)(f.default.entry),children:[x?(0,p.jsx)(c.Slip,{id:"here",still:!0,style:(0,o.css)(f.default.tab),paper:(0,o.css)(f.default.paper)}):null,P]})}),n[10]=P,n[11]=x,n[12]=y,n[13]=b,n[14]=w):w=n[14],w}},191,[35,119,56,58,60,61,179,192,194,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.Sign=function(s){const c=(0,n.c)(2),{of:u}=s,h=t.shapes[u];let l;c[0]!==h?(l=(0,o.jsx)("svg",{viewBox:"0 0 24 24",width:20,height:20,fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":!0,children:(0,o.jsx)("path",{d:h})}),c[0]=h,c[1]=l):l=c[1];return l};var n=r(d[0]),t=r(d[1]),o=r(d[2])},192,[35,193,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"shapes",{enumerable:!0,get:function(){return t}});const t={home:'M4 11.2 12 4.6l8 6.6V20h-5.6v-5.4H9.6V20H4z',tasks:'m3.8 7.2 2.1 2.1 3.7-4.2M3.8 16.4l2.1 2.1 3.7-4.2M13.4 7.4h6.8M13.4 16.6h6.8',routines:'M13.4 3.4 5 13.8h6.2l-.8 6.8L19 10.2h-6.4z',graph:'M8.4 7.2l7 1.6M7 8.9l2 6.6M16.2 11.3l-4.9 5M8.5 6.6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M20.5 9.4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M12.2 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0'}},193,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "item": "VZ0JdG_item",
    "entry": "VZ0JdG_entry",
    "sidebar": "VZ0JdG_sidebar",
    "paper": "VZ0JdG_paper",
    "space": "VZ0JdG_space",
    "list": "VZ0JdG_list",
    "sign": "VZ0JdG_sign",
    "name": "VZ0JdG_name",
    "tab": "VZ0JdG_tab"
  }, {
    unstable_styles: {
      "item": {
        "$$css": true,
        "_": "VZ0JdG_item"
      },
      "entry": {
        "$$css": true,
        "_": "VZ0JdG_entry"
      },
      "sidebar": {
        "$$css": true,
        "_": "VZ0JdG_sidebar"
      },
      "paper": {
        "$$css": true,
        "_": "VZ0JdG_paper"
      },
      "space": {
        "$$css": true,
        "_": "VZ0JdG_space"
      },
      "list": {
        "$$css": true,
        "_": "VZ0JdG_list"
      },
      "sign": {
        "$$css": true,
        "_": "VZ0JdG_sign"
      },
      "name": {
        "$$css": true,
        "_": "VZ0JdG_name"
      },
      "tab": {
        "$$css": true,
        "_": "VZ0JdG_tab"
      }
    }
  }, {});
},194,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "title": "MxbR6G_title",
    "label": "MxbR6G_label",
    "page": "MxbR6G_page",
    "thumb": "MxbR6G_thumb",
    "app": "MxbR6G_app",
    "emoji": "MxbR6G_emoji",
    "choice": "MxbR6G_choice",
    "below": "MxbR6G_below",
    "sheet": "MxbR6G_sheet",
    "recordings": "MxbR6G_recordings",
    "name": "MxbR6G_name",
    "note": "MxbR6G_note",
    "window": "MxbR6G_window",
    "atHome": "MxbR6G_atHome",
    "atList": "MxbR6G_atList",
    "switch": "MxbR6G_switch"
  }, {
    unstable_styles: {
      "title": {
        "$$css": true,
        "_": "MxbR6G_title"
      },
      "label": {
        "$$css": true,
        "_": "MxbR6G_label"
      },
      "page": {
        "$$css": true,
        "_": "MxbR6G_page"
      },
      "thumb": {
        "$$css": true,
        "_": "MxbR6G_thumb"
      },
      "app": {
        "$$css": true,
        "_": "MxbR6G_app"
      },
      "emoji": {
        "$$css": true,
        "_": "MxbR6G_emoji"
      },
      "choice": {
        "$$css": true,
        "_": "MxbR6G_choice"
      },
      "below": {
        "$$css": true,
        "_": "MxbR6G_below"
      },
      "sheet": {
        "$$css": true,
        "_": "MxbR6G_sheet"
      },
      "recordings": {
        "$$css": true,
        "_": "MxbR6G_recordings"
      },
      "name": {
        "$$css": true,
        "_": "MxbR6G_name"
      },
      "note": {
        "$$css": true,
        "_": "MxbR6G_note"
      },
      "window": {
        "$$css": true,
        "_": "MxbR6G_window"
      },
      "atHome": {
        "$$css": true,
        "_": "MxbR6G_atHome"
      },
      "atList": {
        "$$css": true,
        "_": "MxbR6G_atList"
      },
      "switch": {
        "$$css": true,
        "_": "MxbR6G_switch"
      }
    }
  }, {});
},195,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Rain=function(){const e=(0,s.c)(107),S=(0,c.useTexts)().rain,[p,w]=(0,t.useState)(!1),[T,v]=(0,t.useState)(!1),[k,q]=(0,t.useState)(""),$=(0,t.useRef)(null),R=(0,t.useRef)(-1/0),z=(0,t.useRef)(void 0);let H;e[0]!==p||e[1]!==S.change.done||e[2]!==S.change.undone||e[3]!==S.list.added?(H=()=>{const e=performance.now();e-R.current<u.motion.move||(R.current=e,clearTimeout(z.current),v(!1),p||(z.current=setTimeout(()=>v(!0),2*u.motion.move)),w(!p),$.current.scrollIntoView({block:"nearest",behavior:(0,h.prefersStill)()?"auto":"smooth"}),q(p?S.change.undone:`${S.change.done} ${S.list.added}`))},e[0]=p,e[1]=S.change.done,e[2]=S.change.undone,e[3]=S.list.added,e[4]=H):H=e[4];const F=H,L=T?"plain":"doing",M=p?"listitem":void 0;let O,P,A,B;e[5]===Symbol.for("react.memo_cache_sentinel")?(O=(0,o.css)(_.default.slip,_.default.umbrellas),P=(0,o.css)(_.default.settles),e[5]=O,e[6]=P):(O=e[5],P=e[6]);e[7]!==S.list.added?(A=(0,j.jsx)(f.SlipTitle,{emoji:y.emoji.added,children:S.list.added}),e[7]=S.list.added,e[8]=A):A=e[8];e[9]!==L||e[10]!==M||e[11]!==A?(B=(0,j.jsx)(f.Slip,{id:"umbrellas",tone:L,role:M,style:O,paper:P,children:A}),e[9]=L,e[10]=M,e[11]=A,e[12]=B):B=e[12];const I=B;let V,C;e[13]===Symbol.for("react.memo_cache_sentinel")?(V=(0,j.jsx)(x.Films,{}),C=(0,o.css)(_.default.rain),e[13]=V,e[14]=C):(V=e[13],C=e[14]);const D=p&&_.default.looksAtList;let E,G,J,K,N,Q,U,W,X,Y,Z,ee,se,te,le;e[15]!==D?(E=(0,o.css)(_.default.asks,D),e[15]=D,e[16]=E):E=e[16];e[17]===Symbol.for("react.memo_cache_sentinel")?(G=(0,j.jsx)(f.Head,{of:"ada",lean:-30,view:"0 0 100 100",style:(0,o.css)(_.default.ada)}),e[17]=G):G=e[17];e[18]===Symbol.for("react.memo_cache_sentinel")?(J=(0,o.css)(_.default.question),e[18]=J):J=e[18];e[19]===Symbol.for("react.memo_cache_sentinel")?(K=(0,o.css)(_.default.asked),e[19]=K):K=e[19];e[20]===Symbol.for("react.memo_cache_sentinel")?(N=(0,j.jsx)(f.Text,{as:"inline",style:(0,o.css)("unseen"),children:`${n.nameOf.ada}: `}),e[20]=N):N=e[20];e[21]!==S.question?(Q=(0,j.jsxs)(f.Text,{style:K,children:[N,S.question]}),e[21]=S.question,e[22]=Q):Q=e[22];e[23]!==S.request?(U=(0,j.jsx)(f.Text,{children:S.request}),e[23]=S.request,e[24]=U):U=e[24];e[25]!==Q||e[26]!==U?(W=(0,j.jsxs)(l.default,{style:J,children:[Q,U]}),e[25]=Q,e[26]=U,e[27]=W):W=e[27];e[28]!==E||e[29]!==W?(X=(0,j.jsxs)(l.default,{style:E,children:[G,W]}),e[28]=E,e[29]=W,e[30]=X):X=e[30];e[31]===Symbol.for("react.memo_cache_sentinel")?(Y=(0,o.css)(_.default.ground),e[31]=Y):Y=e[31];e[32]===Symbol.for("react.memo_cache_sentinel")?(Z=(0,o.css)(_.default.answers),e[32]=Z):Z=e[32];e[33]===Symbol.for("react.memo_cache_sentinel")?(ee=(0,j.jsx)(f.Head,{of:"bird",facing:"left",lean:14,view:"0 0 100 100",style:(0,o.css)(_.default.bird)}),e[33]=ee):ee=e[33];e[34]===Symbol.for("react.memo_cache_sentinel")?(se=(0,o.css)(_.default.answer,"on-slip"),e[34]=se):se=e[34];e[35]===Symbol.for("react.memo_cache_sentinel")?(te=(0,o.css)(_.default.answered),e[35]=te):te=e[35];e[36]===Symbol.for("react.memo_cache_sentinel")?(le=(0,o.css)("unseen"),e[36]=le):le=e[36];const ne=`${S.assistant}: `;let ce,ae,oe,ie,re,de,ue,me,fe,he,ye;e[37]!==ne?(ce=(0,j.jsx)(f.Text,{as:"inline",style:le,children:ne}),e[37]=ne,e[38]=ce):ce=e[38];e[39]!==S.answer||e[40]!==ce?(ae=(0,j.jsxs)(f.Text,{style:te,children:[ce,S.answer]}),e[39]=S.answer,e[40]=ce,e[41]=ae):ae=e[41];e[42]===Symbol.for("react.memo_cache_sentinel")?(oe=(0,o.css)(_.default.sources),e[42]=oe):oe=e[42];e[43]!==S.sources?(ie=(0,j.jsx)(f.Text,{as:"box",size:"small",soft:!0,children:S.sources}),e[43]=S.sources,e[44]=ie):ie=e[44];e[45]===Symbol.for("react.memo_cache_sentinel")?(re=(0,o.css)(_.default.source),de=(0,j.jsx)(f.Text,{as:"box","aria-hidden":!0,children:y.emoji.page}),e[45]=re,e[46]=de):(re=e[45],de=e[46]);e[47]===Symbol.for("react.memo_cache_sentinel")?(ue=(0,o.css)(_.default.link),e[47]=ue):ue=e[47];e[48]!==S.source?(me=(0,j.jsxs)(l.default,{style:re,children:[de,(0,j.jsx)(f.Link,{href:"#together",style:ue,children:S.source})]}),e[48]=S.source,e[49]=me):me=e[49];e[50]!==ie||e[51]!==me?(fe=(0,j.jsxs)(l.default,{style:oe,children:[ie,me]}),e[50]=ie,e[51]=me,e[52]=fe):fe=e[52];e[53]!==ae||e[54]!==fe?(he=(0,j.jsxs)(l.default,{style:Z,children:[ee,(0,j.jsxs)(l.default,{style:se,children:[ae,fe]})]}),e[53]=ae,e[54]=fe,e[55]=he):he=e[55];e[56]===Symbol.for("react.memo_cache_sentinel")?(ye=(0,o.css)(_.default.panel),e[56]=ye):ye=e[56];const xe=String(p);let je,be;e[57]===Symbol.for("react.memo_cache_sentinel")?(je=(0,o.css)(_.default.pair),e[57]=je):je=e[57];e[58]===Symbol.for("react.memo_cache_sentinel")?(be=(0,o.css)(_.default.change),e[58]=be):be=e[58];const Se=p?S.change.done:S.change.pending;let pe,ge,we,Te;e[59]!==Se?(pe=(0,j.jsx)(f.Text,{as:"box",size:"small",children:Se}),e[59]=Se,e[60]=pe):pe=e[60];e[61]===Symbol.for("react.memo_cache_sentinel")?(ge=(0,o.css)(_.default.choice),e[61]=ge):ge=e[61];e[62]!==p||e[63]!==S.list.added||e[64]!==I?(we=p?(0,j.jsx)(f.Text,{as:"box",style:(0,o.css)(_.default.gone),children:S.list.added}):I,e[62]=p,e[63]=S.list.added,e[64]=I,e[65]=we):we=e[65];e[66]===Symbol.for("react.memo_cache_sentinel")?(Te=(0,o.css)(_.default.press),e[66]=Te):Te=e[66];const ve=p?"paper":"strong",ke=p?S.change.undo:S.change.apply;let qe,$e,Re;e[67]!==F||e[68]!==ve||e[69]!==ke?(qe=(0,j.jsx)(l.default,{style:Te,children:(0,j.jsx)(f.Button,{kind:ve,onPress:F,children:ke})}),e[67]=F,e[68]=ve,e[69]=ke,e[70]=qe):qe=e[70];e[71]!==we||e[72]!==qe?($e=(0,j.jsxs)(l.default,{style:ge,children:[we,qe]}),e[71]=we,e[72]=qe,e[73]=$e):$e=e[73];e[74]!==pe||e[75]!==$e?(Re=(0,j.jsxs)(l.default,{style:be,children:[pe,$e]}),e[74]=pe,e[75]=$e,e[76]=Re):Re=e[76];const ze=p&&_.default.landing;let He,Fe,Le,Me,Oe;e[77]!==ze?(He=(0,o.css)(ze),e[77]=ze,e[78]=He):He=e[78];e[79]===Symbol.for("react.memo_cache_sentinel")?(Fe=(0,o.css)(_.default.listTitle),e[79]=Fe):Fe=e[79];e[80]!==S.list.title?(Le=(0,j.jsx)(f.Heading,{level:3,size:"body",id:"shopping-title",style:Fe,children:S.list.title}),e[80]=S.list.title,e[81]=Le):Le=e[81];e[82]===Symbol.for("react.memo_cache_sentinel")?(Me=(0,o.css)(_.default.list),e[82]=Me):Me=e[82];e[83]!==S.list.rows?(Oe=S.list.rows.map(b),e[83]=S.list.rows,e[84]=Oe):Oe=e[84];const Pe=p?I:null;let Ae,Be,Ie,Ve,Ce,De,Ee;e[85]!==Oe||e[86]!==Pe?(Ae=(0,j.jsxs)(l.default,{role:"list","aria-labelledby":"shopping-title",style:Me,children:[Oe,Pe]}),e[85]=Oe,e[86]=Pe,e[87]=Ae):Ae=e[87];e[88]!==He||e[89]!==Le||e[90]!==Ae?(Be=(0,j.jsxs)(l.default,{style:He,children:[Le,Ae]}),e[88]=He,e[89]=Le,e[90]=Ae,e[91]=Be):Be=e[91];e[92]!==xe||e[93]!==Re||e[94]!==Be?(Ie=(0,j.jsx)(l.default,{ref:$,style:ye,children:(0,j.jsxs)(f.Flight,{arrangement:xe,style:je,children:[Re,Be]})}),e[92]=xe,e[93]=Re,e[94]=Be,e[95]=Ie):Ie=e[95];e[96]!==he||e[97]!==Ie?(Ve=(0,j.jsxs)(l.default,{style:Y,children:[he,Ie]}),e[96]=he,e[97]=Ie,e[98]=Ve):Ve=e[98];e[99]===Symbol.for("react.memo_cache_sentinel")?(Ce=(0,o.css)("unseen"),e[99]=Ce):Ce=e[99];e[100]!==k?(De=(0,j.jsx)(f.Text,{as:"box",role:"status",style:Ce,children:k}),e[100]=k,e[101]=De):De=e[101];e[102]!==S||e[103]!==X||e[104]!==Ve||e[105]!==De?(Ee=(0,j.jsxs)(f.Stop,{id:"rain",texts:S,below:V,style:C,children:[X,Ve,De]}),e[102]=S,e[103]=X,e[104]=Ve,e[105]=De,e[106]=Ee):Ee=e[106];return Ee};var s=r(d[0]),t=r(d[1]),l=e(r(d[2])),n=r(d[3]),c=r(d[4]),o=r(d[5]),u=r(d[6]),f=r(d[7]),h=r(d[8]),y=r(d[9]),x=r(d[10]),_=e(r(d[11])),j=r(d[12]);function b(e,s){return(0,j.jsx)(f.Slip,{id:`row-${s}`,role:"listitem",style:(0,o.css)(_.default.slip),children:(0,j.jsx)(f.SlipTitle,{emoji:y.emoji.rows[s],children:e})},e)}},196,[35,9,56,185,58,60,128,61,143,197,198,200,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"emoji",{enumerable:!0,get:function(){return t}});const t={page:r(d[0]).emoji,rows:['\ud83d\udd6f\ufe0f'],added:'\u2602\ufe0f'}},197,[183]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Films=function(){const e=(0,t.c)(10),{rain:x,day:y}=(0,l.useTexts)();let _,h,j,b,p,v;e[0]===Symbol.for("react.memo_cache_sentinel")?(_={tone:"late"},h=(0,n.css)(c.default.films,"tone-late"),e[0]=_,e[1]=h):(_=e[0],h=e[1]);e[2]!==x?(j=f.map(e=>{const{id:t,sound:l}=e,{title:f,text:y,alt:_}=x.films[t];return(0,u.jsxs)(s.default,{id:t,role:"group","aria-labelledby":`${t}-title`,style:(0,n.css)(c.default.row),children:[(0,u.jsxs)(s.default,{style:(0,n.css)(c.default.words),children:[(0,u.jsx)(o.Heading,{level:3,id:`${t}-title`,children:f}),(0,u.jsx)(o.Text,{style:(0,n.css)(c.default.text),children:y})]}),(0,u.jsx)(o.Film,{clip:t,alt:_,sound:l})]},t)}),e[2]=x,e[3]=j):j=e[3];e[4]===Symbol.for("react.memo_cache_sentinel")?(b=(0,n.css)(c.default.note),e[4]=b):b=e[4];e[5]!==y.recording.note?(p=(0,u.jsx)(o.Text,{size:"small",soft:!0,style:b,children:y.recording.note}),e[5]=y.recording.note,e[6]=p):p=e[6];e[7]!==j||e[8]!==p?(v=(0,u.jsxs)(s.default,{dataSet:_,style:h,children:[j,p]}),e[7]=j,e[8]=p,e[9]=v):v=e[9];return v};var t=r(d[0]),s=e(r(d[1])),l=r(d[2]),n=r(d[3]),o=r(d[4]),c=e(r(d[5])),u=r(d[6]);const f=[{id:'assistant',sound:!1},{id:'voice',sound:!0}]},198,[35,56,58,60,61,199,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "row": "jH_jNa_row",
    "text": "jH_jNa_text",
    "films": "jH_jNa_films",
    "words": "jH_jNa_words",
    "note": "jH_jNa_note"
  }, {
    unstable_styles: {
      "row": {
        "$$css": true,
        "_": "jH_jNa_row"
      },
      "text": {
        "$$css": true,
        "_": "jH_jNa_text"
      },
      "films": {
        "$$css": true,
        "_": "jH_jNa_films"
      },
      "words": {
        "$$css": true,
        "_": "jH_jNa_words"
      },
      "note": {
        "$$css": true,
        "_": "jH_jNa_note"
      }
    }
  }, {});
},199,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "panel": "koo3Jq_panel",
    "change": "koo3Jq_change",
    "slip": "koo3Jq_slip",
    "landing": "koo3Jq_landing",
    "gone": "koo3Jq_gone",
    "choice": "koo3Jq_choice",
    "sources": "koo3Jq_sources",
    "question": "koo3Jq_question",
    "list": "koo3Jq_list",
    "answer": "koo3Jq_answer",
    "rain": "koo3Jq_rain",
    "pair": "koo3Jq_pair",
    "press": "koo3Jq_press",
    "ada": "koo3Jq_ada",
    "umbrellas": "koo3Jq_umbrellas",
    "answers": "koo3Jq_answers",
    "listTitle": "koo3Jq_listTitle",
    "settles": "koo3Jq_settles",
    "bird": "koo3Jq_bird",
    "looksAtList": "koo3Jq_looksAtList",
    "answered": "koo3Jq_answered",
    "source": "koo3Jq_source",
    "link": "koo3Jq_link",
    "ground": "koo3Jq_ground",
    "asks": "koo3Jq_asks",
    "asked": "koo3Jq_asked"
  }, {
    unstable_styles: {
      "panel": {
        "$$css": true,
        "_": "koo3Jq_panel"
      },
      "change": {
        "$$css": true,
        "_": "koo3Jq_change"
      },
      "slip": {
        "$$css": true,
        "_": "koo3Jq_slip"
      },
      "landing": {
        "$$css": true,
        "_": "koo3Jq_landing"
      },
      "gone": {
        "$$css": true,
        "_": "koo3Jq_gone"
      },
      "choice": {
        "$$css": true,
        "_": "koo3Jq_choice"
      },
      "sources": {
        "$$css": true,
        "_": "koo3Jq_sources"
      },
      "question": {
        "$$css": true,
        "_": "koo3Jq_question"
      },
      "list": {
        "$$css": true,
        "_": "koo3Jq_list"
      },
      "answer": {
        "$$css": true,
        "_": "koo3Jq_answer"
      },
      "rain": {
        "$$css": true,
        "_": "koo3Jq_rain"
      },
      "pair": {
        "$$css": true,
        "_": "koo3Jq_pair"
      },
      "press": {
        "$$css": true,
        "_": "koo3Jq_press"
      },
      "ada": {
        "$$css": true,
        "_": "koo3Jq_ada"
      },
      "umbrellas": {
        "$$css": true,
        "_": "koo3Jq_umbrellas"
      },
      "answers": {
        "$$css": true,
        "_": "koo3Jq_answers"
      },
      "listTitle": {
        "$$css": true,
        "_": "koo3Jq_listTitle"
      },
      "settles": {
        "$$css": true,
        "_": "koo3Jq_settles"
      },
      "bird": {
        "$$css": true,
        "_": "koo3Jq_bird"
      },
      "looksAtList": {
        "$$css": true,
        "_": "koo3Jq_looksAtList"
      },
      "answered": {
        "$$css": true,
        "_": "koo3Jq_answered"
      },
      "source": {
        "$$css": true,
        "_": "koo3Jq_source"
      },
      "link": {
        "$$css": true,
        "_": "koo3Jq_link"
      },
      "ground": {
        "$$css": true,
        "_": "koo3Jq_ground"
      },
      "asks": {
        "$$css": true,
        "_": "koo3Jq_asks"
      },
      "asked": {
        "$$css": true,
        "_": "koo3Jq_asked"
      }
    }
  }, {});
},200,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Rooms=function(){const e=(0,s.c)(45),S=(0,n.useTexts)().rooms,[p,k]=(0,t.useState)(_);let T;e[0]===Symbol.for("react.memo_cache_sentinel")?(T={},e[0]=T):T=e[0];const[v,R]=(0,t.useState)(T),[O,w]=(0,t.useState)(!1),$=(0,t.useRef)({}),H=(0,t.useRef)(null),C=(0,t.useRef)(null),M=(0,t.useRef)(null);let z,A;e[1]===Symbol.for("react.memo_cache_sentinel")?(z=()=>(0,u.prefersStill)()?void 0:(0,u.whenSeen)(M.current,()=>w(!0),{share:.6,after:500}),A=[],e[1]=z,e[2]=A):(z=e[1],A=e[2]);(0,t.useEffect)(z,A);const E=(e,s)=>t=>{$.current[`${e} ${s}`]=t??void 0},F=(e,s)=>t=>{k({...p,[s]:t});const l="phone"===e?"desk":"phone",[o,n]=[$.current[`${e} ${s}`],$.current[`${l} ${s}`]];for(const e of[o,n].flatMap(j))e.cancel();if(!t)return;"desk"===l&&C.current.scrollIntoView({block:"nearest",behavior:(0,u.prefersStill)()?"auto":"smooth"});const c=(0,f.flyFrom)(n,o.getBoundingClientRect(),{duration:700,lift:90});if(!c)return;R(e=>({...e,[s]:l}));const h=()=>R(e=>({...e,[s]:void 0}));c.finished.then(()=>{if(h(),"phone"!==l)for(const e of[n.closest("li"),H.current])e.animate({transform:["none","scale(1.1)","none"]},300)},h)};let P;e[3]!==v||e[4]!==p?(P=e=>p[e]&&"desk"!==v[e],e[3]=v,e[4]=p,e[5]=P):P=e[5];const B=P;let I;e[6]!==S.room?(I=e=>(0,n.fill)(S.room,{number:e}),e[6]=S.room,e[7]=I):I=e[7];const V=I;let q;e[8]!==S.room?(q=S.room.split("{number}"),e[8]=S.room,e[9]=q):q=e[9];const[D,G]=q;let J,K;e[10]===Symbol.for("react.memo_cache_sentinel")?(J=(0,c.css)(y.default.stop),e[10]=J):J=e[10];e[11]===Symbol.for("react.memo_cache_sentinel")?(K=(0,x.jsx)(f.Head,{of:"mia",facing:"left",lean:11,style:(0,c.css)(y.default.mia)}),e[11]=K):K=e[11];const L=S.phone;let N,Q,U,W,X,Y,Z,ee,se,te,le,oe,ne,ce,ae,re,ie,de,fe;e[12]===Symbol.for("react.memo_cache_sentinel")?(N=(0,c.css)(y.default.phone),e[12]=N):N=e[12];e[13]===Symbol.for("react.memo_cache_sentinel")?(Q=(0,c.css)(y.default.date),e[13]=Q):Q=e[13];e[14]!==S.date?(U=(0,x.jsx)(f.Text,{as:"box",style:Q,children:S.date}),e[14]=S.date,e[15]=U):U=e[15];e[16]===Symbol.for("react.memo_cache_sentinel")?(W=(0,c.css)(y.default.widget,"on-slip"),e[16]=W):W=e[16];e[17]===Symbol.for("react.memo_cache_sentinel")?(X=(0,c.css)(y.default.name),e[17]=X):X=e[17];e[18]===Symbol.for("react.memo_cache_sentinel")?(Y=(0,c.css)(y.default.title),e[18]=Y):Y=e[18];e[19]!==S.list.title?(Z=(0,x.jsx)(f.Heading,{level:3,size:"body",id:"rooms-list",style:Y,children:S.list.title}),e[19]=S.list.title,e[20]=Z):Z=e[20];e[21]===Symbol.for("react.memo_cache_sentinel")?(ee=(0,c.css)(y.default.asOf),e[21]=ee):ee=e[21];e[22]!==S.list.asOf?(se=(0,x.jsx)(f.Text,{as:"box",soft:!0,style:ee,children:S.list.asOf}),e[22]=S.list.asOf,e[23]=se):se=e[23];e[24]!==Z||e[25]!==se?(te=(0,x.jsxs)(l.default,{style:X,children:[Z,se]}),e[24]=Z,e[25]=se,e[26]=te):te=e[26];e[27]===Symbol.for("react.memo_cache_sentinel")?(le=(0,c.css)(y.default.desk),e[27]=le):le=e[27];e[28]===Symbol.for("react.memo_cache_sentinel")?(oe=(0,c.css)(y.default.top),e[28]=oe):oe=e[28];e[29]===Symbol.for("react.memo_cache_sentinel")?(ne=(0,x.jsx)(f.SmallHead,{of:"ben",style:(0,c.css)(y.default.ben),label:o.nameOf.ben}),e[29]=ne):ne=e[29];e[30]===Symbol.for("react.memo_cache_sentinel")?(ce=(0,c.css)(y.default.where),e[30]=ce):ce=e[30];e[31]!==S.desk?(ae=(0,x.jsx)(f.Heading,{level:3,size:"body",id:"rooms-desk",style:ce,children:S.desk}),e[31]=S.desk,e[32]=ae):ae=e[32];e[33]===Symbol.for("react.memo_cache_sentinel")?(re=(0,c.css)(y.default.count),e[33]=re):re=e[33];e[34]===Symbol.for("react.memo_cache_sentinel")?(ie=(0,c.css)(y.default.counted),e[34]=ie):ie=e[34];e[35]!==B||e[36]!==S.count?(de=(0,n.fill)(S.count,{done:b.filter(B).length,all:h.all}),e[35]=B,e[36]=S.count,e[37]=de):de=e[37];e[38]!==de?(fe=(0,x.jsx)(f.Text,{as:"box",style:ie,children:de}),e[38]=de,e[39]=fe):fe=e[39];const me=l.default;let ue;e[40]===Symbol.for("react.memo_cache_sentinel")?(ue=(0,c.css)(y.default.fields),e[40]=ue):ue=e[40];const he=b.map(e=>{const s=(0,x.jsxs)(f.Text,{as:"box",style:(0,c.css)(y.default.number),children:[(0,x.jsx)(f.Text,{as:"inline",style:(0,c.css)("unseen"),children:D}),e,(0,x.jsx)(f.Text,{as:"inline",style:(0,c.css)("unseen"),children:G})]}),t=h.today.find(s=>s.room===e)?.room;return(0,x.jsx)(l.default,{role:"listitem",style:(0,c.css)("on-slip",y.default.field,B(e)&&y.default.ready,"desk"===v[e]&&y.default.landing),children:t?(0,x.jsx)(f.Tick,{by:"mia",checked:p[e],onChange:F("desk",t),boxRef:E("desk",t),style:(0,c.css)(y.default.fieldTick),children:s}):(0,x.jsxs)(x.Fragment,{children:[(0,x.jsx)(f.Text,{as:"box",style:(0,c.css)(y.default.sign),children:(0,x.jsx)(f.Text,{as:"inline",style:(0,c.css)("unseen"),children:S.ready})}),s]})},e)});let ye;e[41]!==me||e[42]!==ue||e[43]!==he?(ye=(0,x.jsx)(me,{role:"list","aria-labelledby":"rooms-desk",style:ue,children:he}),e[41]=me,e[42]=ue,e[43]=he,e[44]=ye):ye=e[44];return(0,x.jsxs)(f.Stop,{id:"rooms",texts:S,small:"scene",style:J,children:[K,(0,x.jsxs)(f.Phone,{of:"mia",label:L,style:N,children:[U,(0,x.jsxs)(l.default,{ref:M,style:W,children:[te,(0,x.jsx)(l.default,{role:"list","aria-labelledby":"rooms-list",children:h.today.map((e,s)=>{const{room:t}=e;return(0,x.jsx)(l.default,{role:"listitem",style:(0,c.css)(y.default.row,"phone"===v[t]&&y.default.landing,O&&t===h.next&&!p[t]&&y.default.asks),children:(0,x.jsx)(f.Tick,{by:"mia",checked:p[t],onChange:F("phone",t),boxRef:E("phone",t),style:(0,c.css)(y.default.tick),children:(0,x.jsxs)(l.default,{style:(0,c.css)(y.default.words),children:[(0,x.jsx)(f.Text,{as:"box",style:(0,c.css)(y.default.room),children:V(t)}),(0,x.jsx)(f.Text,{as:"box",soft:!0,style:(0,c.css)(y.default.detail),children:S.list.details[s]})]})})},t)})})]})]}),(0,x.jsxs)(l.default,{ref:C,style:le,children:[(0,x.jsxs)(l.default,{style:oe,children:[ne,(0,x.jsxs)(l.default,{children:[ae,(0,x.jsx)(l.default,{ref:H,role:"status",style:re,children:fe})]})]}),ye]})]})};var s=r(d[0]),t=r(d[1]),l=e(r(d[2])),o=r(d[3]),n=r(d[4]),c=r(d[5]),f=r(d[6]),u=r(d[7]),h=r(d[8]),y=e(r(d[9])),x=r(d[10]);const b=Array.from({length:h.all},(e,s)=>s+1),_=Object.fromEntries(b.map(e=>[e,h.today.find(s=>s.room===e)?.ready??!0]));function j(e){return e.getAnimations()}},201,[35,9,56,185,58,60,61,143,181,202,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "where": "jWna1G_where",
    "room": "jWna1G_room",
    "landing": "jWna1G_landing",
    "count": "jWna1G_count",
    "fields": "jWna1G_fields",
    "fieldTick": "jWna1G_fieldTick",
    "counted": "jWna1G_counted",
    "date": "jWna1G_date",
    "tick": "jWna1G_tick",
    "asOf": "jWna1G_asOf",
    "words": "jWna1G_words",
    "top": "jWna1G_top",
    "stop": "jWna1G_stop",
    "asks": "jWna1G_asks",
    "mia": "jWna1G_mia",
    "ask": "jWna1G_ask",
    "detail": "jWna1G_detail",
    "field": "jWna1G_field",
    "widget": "jWna1G_widget",
    "number": "jWna1G_number",
    "row": "jWna1G_row",
    "sign": "jWna1G_sign",
    "title": "jWna1G_title",
    "desk": "jWna1G_desk",
    "phone": "jWna1G_phone",
    "ready": "jWna1G_ready",
    "name": "jWna1G_name",
    "ben": "jWna1G_ben"
  }, {
    unstable_styles: {
      "where": {
        "$$css": true,
        "_": "jWna1G_where"
      },
      "room": {
        "$$css": true,
        "_": "jWna1G_room"
      },
      "landing": {
        "$$css": true,
        "_": "jWna1G_landing"
      },
      "count": {
        "$$css": true,
        "_": "jWna1G_count"
      },
      "fields": {
        "$$css": true,
        "_": "jWna1G_fields"
      },
      "fieldTick": {
        "$$css": true,
        "_": "jWna1G_fieldTick"
      },
      "counted": {
        "$$css": true,
        "_": "jWna1G_counted"
      },
      "date": {
        "$$css": true,
        "_": "jWna1G_date"
      },
      "tick": {
        "$$css": true,
        "_": "jWna1G_tick"
      },
      "asOf": {
        "$$css": true,
        "_": "jWna1G_asOf"
      },
      "words": {
        "$$css": true,
        "_": "jWna1G_words"
      },
      "top": {
        "$$css": true,
        "_": "jWna1G_top"
      },
      "stop": {
        "$$css": true,
        "_": "jWna1G_stop"
      },
      "asks": {
        "$$css": true,
        "_": "jWna1G_asks"
      },
      "mia": {
        "$$css": true,
        "_": "jWna1G_mia"
      },
      "ask": {
        "$$css": true,
        "_": "jWna1G_ask"
      },
      "detail": {
        "$$css": true,
        "_": "jWna1G_detail"
      },
      "field": {
        "$$css": true,
        "_": "jWna1G_field"
      },
      "widget": {
        "$$css": true,
        "_": "jWna1G_widget"
      },
      "number": {
        "$$css": true,
        "_": "jWna1G_number"
      },
      "row": {
        "$$css": true,
        "_": "jWna1G_row"
      },
      "sign": {
        "$$css": true,
        "_": "jWna1G_sign"
      },
      "title": {
        "$$css": true,
        "_": "jWna1G_title"
      },
      "desk": {
        "$$css": true,
        "_": "jWna1G_desk"
      },
      "phone": {
        "$$css": true,
        "_": "jWna1G_phone"
      },
      "ready": {
        "$$css": true,
        "_": "jWna1G_ready"
      },
      "name": {
        "$$css": true,
        "_": "jWna1G_name"
      },
      "ben": {
        "$$css": true,
        "_": "jWna1G_ben"
      }
    }
  }, {});
},202,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Start=function(){const e=(0,t.c)(44),l=(0,c.useTexts)().start;let p,b,S,N,k,v,H,T,z,C,M,w,A,F;e[0]===Symbol.for("react.memo_cache_sentinel")?(p=(0,o.css)(h.default.start,"tone-morning"),e[0]=p):p=e[0];e[1]===Symbol.for("react.memo_cache_sentinel")?(b={tone:"morning"},S=(0,o.css)(h.default.column,h.default.trying),e[1]=b,e[2]=S):(b=e[1],S=e[2]);e[3]===Symbol.for("react.memo_cache_sentinel")?(N=(0,o.css)(h.default.words),e[3]=N):N=e[3];e[4]!==l.title?(k=(0,j.jsx)(f.Heading,{level:2,id:"start-title",children:l.title}),e[4]=l.title,e[5]=k):k=e[5];e[6]===Symbol.for("react.memo_cache_sentinel")?(v=(0,o.css)(h.default.text),e[6]=v):v=e[6];e[7]!==l.docker?(H=(0,j.jsx)(f.Link,{href:n.links.docker,children:l.docker}),e[7]=l.docker,e[8]=H):H=e[8];e[9]!==l.text||e[10]!==H?(T=(0,c.fillWith)(l.text,{docker:H}),e[9]=l.text,e[10]=H,e[11]=T):T=e[11];e[12]!==T?(z=(0,j.jsx)(f.Text,{size:"lead",style:v,children:T}),e[12]=T,e[13]=z):z=e[13];e[14]!==k||e[15]!==z?(C=(0,j.jsxs)(s.default,{style:N,children:[k,z]}),e[14]=k,e[15]=z,e[16]=C):C=e[16];e[17]===Symbol.for("react.memo_cache_sentinel")?(M=(0,j.jsx)(u.Command,{}),e[17]=M):M=e[17];e[18]!==l.steps?(w=l.steps.map(y),e[18]=l.steps,e[19]=w):w=e[19];e[20]!==w?(A=(0,j.jsx)("ol",{className:h.default.steps,children:w}),e[20]=w,e[21]=A):A=e[21];e[22]===Symbol.for("react.memo_cache_sentinel")?(F=(0,o.css)(h.default.inside),e[22]=F):F=e[22];const W=l.inside.title;let B,L,O,P,V,q,D,E,G,I,J;e[23]!==l.inside.parts?(B=l.inside.parts.map(_),e[23]=l.inside.parts,e[24]=B):B=e[24];e[25]!==B?(L=(0,j.jsx)("dl",{className:h.default.parts,children:B}),e[25]=B,e[26]=L):L=e[26];e[27]!==l.inside.outside?(O=(0,j.jsx)(f.Text,{size:"small",children:l.inside.outside}),e[27]=l.inside.outside,e[28]=O):O=e[28];e[29]!==l.inside.title||e[30]!==L||e[31]!==O?(P=(0,j.jsx)(s.default,{style:F,children:(0,j.jsxs)(f.Fold,{title:W,children:[L,O]})}),e[29]=l.inside.title,e[30]=L,e[31]=O,e[32]=P):P=e[32];e[33]!==A||e[34]!==P||e[35]!==C?(V=(0,j.jsxs)(s.default,{dataSet:b,style:S,children:[C,M,A,P]}),e[33]=A,e[34]=P,e[35]=C,e[36]=V):V=e[36];e[37]===Symbol.for("react.memo_cache_sentinel")?(q={tone:"paper"},D=(0,o.css)(h.default.paper),e[37]=q,e[38]=D):(q=e[37],D=e[38]);e[39]===Symbol.for("react.memo_cache_sentinel")?(E=(0,o.css)(h.default.column),e[39]=E):E=e[39];e[40]===Symbol.for("react.memo_cache_sentinel")?(G=(0,j.jsx)(f.Head,{of:"ben",facing:"left",style:(0,o.css)(h.default.ben)}),e[40]=G):G=e[40];e[41]===Symbol.for("react.memo_cache_sentinel")?(I=(0,j.jsx)(s.default,{dataSet:q,style:D,children:(0,j.jsxs)(s.default,{style:E,children:[G,(0,j.jsx)("svg",{viewBox:"-120 -690 920 1690",className:h.default.fold,"aria-hidden":"true",children:(0,j.jsx)("path",{fill:"#ffffff",d:"M-1600,641C-700,641 -64,635 136,588H867C1010,631 1500,641 2600,641V700H-1600z"})}),(0,j.jsx)(x.ForAServer,{})]})}),e[41]=I):I=e[41];e[42]!==V?(J=(0,j.jsxs)(s.default,{role:"region","aria-labelledby":"start-title",id:"start",style:p,children:[V,I]}),e[42]=V,e[43]=J):J=e[43];return J};var t=r(d[0]),s=e(r(d[1])),l=r(d[2]),n=r(d[3]),c=r(d[4]),o=r(d[5]),f=r(d[6]),u=r(d[7]),x=r(d[8]),h=e(r(d[9])),j=r(d[10]);function _(e){const{code:t,text:s}=e;return(0,j.jsxs)("div",{children:[(0,j.jsx)("dt",{className:h.default.code,children:t}),(0,j.jsx)("dd",{className:h.default.meaning,children:s})]},t)}function y(e){const{title:t,text:s}=e;return(0,j.jsx)("li",{className:h.default.step,children:(0,j.jsxs)(f.Text,{as:"box",children:[(0,j.jsx)("strong",{className:h.default.strong,children:t})," ",(0,c.fillWith)(s,{url:(0,j.jsx)("strong",{className:h.default.strong,children:l.localAddress})})]})},t)}},203,[35,56,204,117,58,60,61,205,207,206,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"localAddress",{enumerable:!0,get:function(){return t}}),Object.defineProperty(e,"commands",{enumerable:!0,get:function(){return n}});const t='http://localhost:3000',n={unix:['docker run -d --name whispmind \\','  -p 3000:3000 \\','  -e APP_URL=http://localhost:3000 \\','  -e APP_SECRET=$(openssl rand -hex 32) \\','  -v whispmind-data:/data \\','  ghcr.io/mxmahmoud/whispmind:latest'],windows:['docker run -d --name whispmind `','  -p 3000:3000 `','  -e APP_URL=http://localhost:3000 `','  -e "APP_SECRET=$(-join ((1..32) | % { \'{0:x2}\' -f (Get-Random -Max 256) }))" `','  -v whispmind-data:/data `','  ghcr.io/mxmahmoud/whispmind:latest']}},204,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Command=function(){const e=(0,t.c)(46),j=(0,o.useTexts)().start,w=(0,s.useSyncExternalStore)(h,x,_),[S,T]=(0,s.useState)(null),[v,$]=(0,s.useState)(null),B=S??(w?"windows":"unix");let N,A,E;e[0]!==v?(N=()=>{if("copied"!==v)return;const e=setTimeout(()=>$(null),4e3);return()=>clearTimeout(e)},A=[v],e[0]=v,e[1]=N,e[2]=A):(N=e[1],A=e[2]);(0,s.useEffect)(N,A),e[3]===Symbol.for("react.memo_cache_sentinel")?(E=e=>{T(e),$(null)},e[3]=E):E=e[3];const k=E;let C;e[4]!==B?(C=e=>{const t={ArrowRight:1,ArrowLeft:-1}[e.key];if(!t)return;e.preventDefault();const s=y[(y.indexOf(B)+t+y.length)%y.length];k(s),document.getElementById(`tab-${s}`)?.focus()},e[4]=B,e[5]=C):C=e[5];const F=C;let I;e[6]!==B?(I=async()=>{try{await navigator.clipboard.writeText(n.commands[B].join("\n")),$("copied")}catch{getSelection()?.selectAllChildren(document.getElementById(`command-${B}`)),$("selected")}},e[6]=B,e[7]=I):I=e[7];const M=I;let z;e[8]===Symbol.for("react.memo_cache_sentinel")?(z=(0,l.css)(p.default.command),e[8]=z):z=e[8];const D=String("copied"===v);let O;e[9]!==D?(O={copied:D},e[9]=D,e[10]=O):O=e[10];const P=j.choose;let K,L,R,W,q,G;e[11]!==F||e[12]!==B||e[13]!==j.systems?(K=y.map(e=>(0,f.jsx)("button",{type:"button",role:"tab",id:`tab-${e}`,"aria-selected":e===B,"aria-controls":`panel-${e}`,tabIndex:e===B?0:-1,className:p.default.tab,onClick:()=>k(e),onKeyDown:F,children:j.systems[e]},e)),e[11]=F,e[12]=B,e[13]=j.systems,e[14]=K):K=e[14];e[15]!==j.choose||e[16]!==K?(L=(0,f.jsx)("div",{role:"tablist","aria-label":P,className:p.default.tabs,children:K}),e[15]=j.choose,e[16]=K,e[17]=L):L=e[17];e[18]===Symbol.for("react.memo_cache_sentinel")?(R=(0,l.css)(p.default.card,"on-slip"),e[18]=R):R=e[18];e[19]!==B||e[20]!==j.commands?(W=y.map(e=>(0,f.jsxs)("div",{role:"tabpanel",id:`panel-${e}`,"aria-label":j.commands[e],hidden:e!==B,className:p.default.panel,children:[(0,f.jsx)(u.Text,{as:"box",size:"small",soft:!0,style:(0,l.css)(p.default.caption),children:j.commands[e]}),(0,f.jsx)("pre",{id:`command-${e}`,className:p.default.code,children:n.commands[e].map(b)})]},e)),e[19]=B,e[20]=j.commands,e[21]=W):W=e[21];e[22]===Symbol.for("react.memo_cache_sentinel")?(q=(0,l.css)(p.default.copy),e[22]=q):q=e[22];e[23]!==M?(G=()=>{M()},e[23]=M,e[24]=G):G=e[24];const H="copied"===v?j.copied:j.copy;let J;e[25]!==G||e[26]!==H?(J=(0,f.jsx)(c.default,{style:q,children:(0,f.jsx)(u.Button,{kind:"strong",onPress:G,children:H})}),e[25]=G,e[26]=H,e[27]=J):J=e[27];const Q="copied"===v&&"unseen";let U,V,X,Y,Z;e[28]!==Q?(U=(0,l.css)(p.default.result,Q),e[28]=Q,e[29]=U):U=e[29];e[30]!==v||e[31]!==j.copied||e[32]!==j.copyByTouch||e[33]!==j.copyFailed?(V="copied"===v?j.copied:"selected"===v?window.matchMedia("(pointer: coarse)").matches?j.copyByTouch:j.copyFailed:"",e[30]=v,e[31]=j.copied,e[32]=j.copyByTouch,e[33]=j.copyFailed,e[34]=V):V=e[34];e[35]!==U||e[36]!==V?(X=(0,f.jsx)(u.Text,{as:"box",size:"small",role:"status",style:U,children:V}),e[35]=U,e[36]=V,e[37]=X):X=e[37];e[38]!==W||e[39]!==J||e[40]!==X?(Y=(0,f.jsxs)(c.default,{style:R,children:[W,J,X]}),e[38]=W,e[39]=J,e[40]=X,e[41]=Y):Y=e[41];e[42]!==L||e[43]!==Y||e[44]!==O?(Z=(0,f.jsxs)(c.default,{style:z,dataSet:O,children:[L,Y]}),e[42]=L,e[43]=Y,e[44]=O,e[45]=Z):Z=e[45];return Z};var t=r(d[0]),s=r(d[1]),c=e(r(d[2])),n=r(d[3]),o=r(d[4]),l=r(d[5]),u=r(d[6]),p=e(r(d[7])),f=r(d[8]);const y=['unix','windows'],h=()=>()=>{},x=()=>navigator.userAgent.includes('Windows');function b(e){return(0,f.jsx)("code",{className:p.default.line,children:`${e}\n`},e)}function _(){return!1}},205,[35,9,56,204,58,60,61,206,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "tab": "xPv8eG_tab",
    "wink": "xPv8eG_wink",
    "paper": "xPv8eG_paper",
    "columns": "xPv8eG_columns",
    "column": "xPv8eG_column",
    "tabs": "xPv8eG_tabs",
    "command": "xPv8eG_command",
    "panel": "xPv8eG_panel",
    "steps": "xPv8eG_steps",
    "copy": "xPv8eG_copy",
    "line": "xPv8eG_line",
    "caption": "xPv8eG_caption",
    "step": "xPv8eG_step",
    "code": "xPv8eG_code",
    "fold": "xPv8eG_fold",
    "ben": "xPv8eG_ben",
    "result": "xPv8eG_result",
    "link": "xPv8eG_link",
    "need": "xPv8eG_need",
    "card": "xPv8eG_card",
    "start": "xPv8eG_start",
    "strong": "xPv8eG_strong",
    "words": "xPv8eG_words",
    "inside": "xPv8eG_inside",
    "guides": "xPv8eG_guides",
    "parts": "xPv8eG_parts",
    "trying": "xPv8eG_trying",
    "list": "xPv8eG_list",
    "text": "xPv8eG_text",
    "meaning": "xPv8eG_meaning"
  }, {
    unstable_styles: {
      "tab": {
        "$$css": true,
        "_": "xPv8eG_tab"
      },
      "wink": {
        "$$css": true,
        "_": "xPv8eG_wink"
      },
      "paper": {
        "$$css": true,
        "_": "xPv8eG_paper"
      },
      "columns": {
        "$$css": true,
        "_": "xPv8eG_columns"
      },
      "column": {
        "$$css": true,
        "_": "xPv8eG_column"
      },
      "tabs": {
        "$$css": true,
        "_": "xPv8eG_tabs"
      },
      "command": {
        "$$css": true,
        "_": "xPv8eG_command"
      },
      "panel": {
        "$$css": true,
        "_": "xPv8eG_panel"
      },
      "steps": {
        "$$css": true,
        "_": "xPv8eG_steps"
      },
      "copy": {
        "$$css": true,
        "_": "xPv8eG_copy"
      },
      "line": {
        "$$css": true,
        "_": "xPv8eG_line"
      },
      "caption": {
        "$$css": true,
        "_": "xPv8eG_caption"
      },
      "step": {
        "$$css": true,
        "_": "xPv8eG_step"
      },
      "code": {
        "$$css": true,
        "_": "xPv8eG_code"
      },
      "fold": {
        "$$css": true,
        "_": "xPv8eG_fold"
      },
      "ben": {
        "$$css": true,
        "_": "xPv8eG_ben"
      },
      "result": {
        "$$css": true,
        "_": "xPv8eG_result"
      },
      "link": {
        "$$css": true,
        "_": "xPv8eG_link"
      },
      "need": {
        "$$css": true,
        "_": "xPv8eG_need"
      },
      "card": {
        "$$css": true,
        "_": "xPv8eG_card"
      },
      "start": {
        "$$css": true,
        "_": "xPv8eG_start"
      },
      "strong": {
        "$$css": true,
        "_": "xPv8eG_strong"
      },
      "words": {
        "$$css": true,
        "_": "xPv8eG_words"
      },
      "inside": {
        "$$css": true,
        "_": "xPv8eG_inside"
      },
      "guides": {
        "$$css": true,
        "_": "xPv8eG_guides"
      },
      "parts": {
        "$$css": true,
        "_": "xPv8eG_parts"
      },
      "trying": {
        "$$css": true,
        "_": "xPv8eG_trying"
      },
      "list": {
        "$$css": true,
        "_": "xPv8eG_list"
      },
      "text": {
        "$$css": true,
        "_": "xPv8eG_text"
      },
      "meaning": {
        "$$css": true,
        "_": "xPv8eG_meaning"
      }
    }
  }, {});
},206,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function t(t){return t&&t.__esModule?t:{default:t}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.ForAServer=function(){const t=(0,e.c)(55),{need:p,stay:f}=(0,n.useTexts)().start;let j;t[0]===Symbol.for("react.memo_cache_sentinel")?(j=(0,c.css)(h.default.columns),t[0]=j):j=t[0];const k=p.title,y=p.items.trying.title,_=p.items.trying.text;let b,L,T,v,N,S,M;t[1]===Symbol.for("react.memo_cache_sentinel")?(b=(0,c.css)(h.default.link),t[1]=b):b=t[1];t[2]!==p.docker?(L=(0,x.jsx)(o.Link,{href:l.links.docker,style:b,children:p.docker}),t[2]=p.docker,t[3]=L):L=t[3];t[4]!==p.items.trying.text||t[5]!==p.items.trying.title||t[6]!==L?(T=(0,x.jsxs)(u,{title:y,children:[_," ",L]}),t[4]=p.items.trying.text,t[5]=p.items.trying.title,t[6]=L,t[7]=T):T=t[7];t[8]!==p.items.staying.text||t[9]!==p.items.staying.title?(v=(0,x.jsx)(u,{title:p.items.staying.title,children:p.items.staying.text}),t[8]=p.items.staying.text,t[9]=p.items.staying.title,t[10]=v):v=t[10];t[11]!==p.items.nothing.text||t[12]!==p.items.nothing.title?(N=(0,x.jsx)(u,{title:p.items.nothing.title,children:p.items.nothing.text}),t[11]=p.items.nothing.text,t[12]=p.items.nothing.title,t[13]=N):N=t[13];t[14]!==T||t[15]!==v||t[16]!==N?(S=(0,x.jsxs)("dl",{className:`${h.default.list} ${h.default.need}`,children:[T,v,N]}),t[14]=T,t[15]=v,t[16]=N,t[17]=S):S=t[17];t[18]!==p.title||t[19]!==S?(M=(0,x.jsx)(o.Topic,{title:k,children:S}),t[18]=p.title,t[19]=S,t[20]=M):M=t[20];const P=f.title;let $,z,A,F,O,W,q,w,B,C,D,E,G;t[21]!==f.compose.title?($=(0,x.jsx)(o.Link,{href:l.links.compose,children:f.compose.title}),t[21]=f.compose.title,t[22]=$):$=t[22];t[23]!==f.compose.text||t[24]!==$?(z=(0,x.jsx)(u,{title:$,children:f.compose.text}),t[23]=f.compose.text,t[24]=$,t[25]=z):z=t[25];t[26]!==f.https.title?(A=(0,x.jsx)(o.Link,{href:l.links.https,children:f.https.title}),t[26]=f.https.title,t[27]=A):A=t[27];t[28]!==f.https.phone?(F=(0,x.jsx)(o.Link,{href:l.links.onThePhone,children:f.https.phone}),t[28]=f.https.phone,t[29]=F):F=t[29];t[30]!==f.https.text||t[31]!==F?(O=(0,n.fillWith)(f.https.text,{phone:F}),t[30]=f.https.text,t[31]=F,t[32]=O):O=t[32];t[33]!==A||t[34]!==O?(W=(0,x.jsx)(u,{title:A,children:O}),t[33]=A,t[34]=O,t[35]=W):W=t[35];t[36]!==f.backups.title?(q=(0,x.jsx)(o.Link,{href:l.links.deployment,children:f.backups.title}),t[36]=f.backups.title,t[37]=q):q=t[37];t[38]!==f.backups.text||t[39]!==q?(w=(0,x.jsx)(u,{title:q,children:f.backups.text}),t[38]=f.backups.text,t[39]=q,t[40]=w):w=t[40];t[41]!==z||t[42]!==W||t[43]!==w?(B=(0,x.jsxs)("dl",{className:h.default.list,children:[z,W,w]}),t[41]=z,t[42]=W,t[43]=w,t[44]=B):B=t[44];t[45]===Symbol.for("react.memo_cache_sentinel")?(C=(0,c.css)(h.default.guides),t[45]=C):C=t[45];t[46]!==f.guides?(D=(0,x.jsx)(o.Text,{size:"small",soft:!0,style:C,children:f.guides}),t[46]=f.guides,t[47]=D):D=t[47];t[48]!==f.title||t[49]!==B||t[50]!==D?(E=(0,x.jsxs)(o.Topic,{title:P,children:[B,D]}),t[48]=f.title,t[49]=B,t[50]=D,t[51]=E):E=t[51];t[52]!==M||t[53]!==E?(G=(0,x.jsxs)(s.default,{style:j,children:[M,E]}),t[52]=M,t[53]=E,t[54]=G):G=t[54];return G};var e=r(d[0]),s=t(r(d[1])),l=r(d[2]),n=r(d[3]),c=r(d[4]),o=r(d[5]),h=t(r(d[6])),x=r(d[7]);function u(t){const s=(0,e.c)(7),{title:l,children:n}=t;let c,o,u;return s[0]!==l?(c=(0,x.jsx)("dt",{className:h.default.strong,children:l}),s[0]=l,s[1]=c):c=s[1],s[2]!==n?(o=(0,x.jsx)("dd",{className:h.default.meaning,children:n}),s[2]=n,s[3]=o):o=s[3],s[4]!==c||s[5]!==o?(u=(0,x.jsxs)("div",{children:[c,o]}),s[4]=c,s[5]=o,s[6]=u):u=s[6],u}},207,[35,56,117,58,60,61,206,15]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Tips=function(){const e=(0,t.c)(53),j=(0,o.useTexts)().tips,{day:w}=(0,o.useTexts)(),[k,T]=(0,s.useState)("there"),R=(0,s.useRef)(null),v=(0,s.useRef)(null),C=(0,s.useRef)(null),H=(0,s.useRef)(null);let P;e[0]===Symbol.for("react.memo_cache_sentinel")?(P=[],e[0]=P):P=e[0];const $=(0,s.useRef)(P),q=(0,s.useRef)(void 0);let z;e[1]===Symbol.for("react.memo_cache_sentinel")?(z=()=>{for(const e of $.current)e?.cancel();if(clearTimeout(q.current),(0,f.prefersStill)())return;const e=[...b(C.current).querySelectorAll("[data-slip]")].toReversed();$.current=[];for(const[t,s]of e.entries()){const e=b(R.current).querySelector(`[data-kind="${h.finds.find(e=>{const{id:t}=e;return t===s.dataset.slip}).kind}"]`),l=150+t*_;s.style.zIndex=String(t+1),$.current.push((0,u.slipFrom)(s,e.getBoundingClientRect(),{duration:x,delay:l,lift:24}),...[b(C.current),b(H.current)].map(e=>e.animate({transform:["none","translateY(7px)","none"]},{duration:300,delay:l+S})))}T("coming"),q.current=setTimeout(()=>T("there"),150+S)},e[1]=z):z=e[1];const B=z,D=(0,s.useRef)(B);let M,A,E,F,I,L,N,O,W,Y,G,J,K,Q,U,V,X;e[2]===Symbol.for("react.memo_cache_sentinel")?(M=()=>{const[e,t]=[b(v.current),b(C.current)];if((0,f.prefersStill)()||e.getBoundingClientRect().top<window.innerHeight)return;const s=[(0,f.beforePrint)(()=>T("there")),(0,f.whenSeen)(e,()=>T("awaited"),{share:0}),(0,f.whenSeen)(t,()=>D.current(),{share:.6,after:250})];return()=>{for(const e of s)e();clearTimeout(q.current)}},A=[],e[2]=M,e[3]=A):(M=e[2],A=e[3]);(0,s.useEffect)(M,A),e[4]===Symbol.for("react.memo_cache_sentinel")?(E=(0,c.css)(y.default.tips),e[4]=E):E=e[4];e[5]===Symbol.for("react.memo_cache_sentinel")?(F=(0,c.css)(y.default.task),e[5]=F):F=e[5];e[6]!==j.routine.from?(I=(0,p.jsx)(u.Text,{size:"small",soft:!0,children:j.routine.from}),e[6]=j.routine.from,e[7]=I):I=e[7];e[8]===Symbol.for("react.memo_cache_sentinel")?(L=(0,c.css)(y.default.sentence),e[8]=L):L=e[8];if(e[9]!==j.routine.kinds||e[10]!==j.routine.task){let t;e[12]!==j.routine.kinds?(t=(e,t,s)=>t%2?(0,p.jsx)("span",{"data-kind":e,className:s[t+1].startsWith(",")?`${y.default.word} ${y.default.beforeComma}`:y.default.word,children:j.routine.kinds[e]},e):e,e[12]=j.routine.kinds,e[13]=t):t=e[13],N=j.routine.task.split(/\{(\w+)\}/).map(t),e[9]=j.routine.kinds,e[10]=j.routine.task,e[11]=N}else N=e[11];e[14]!==N?(O=(0,p.jsx)(u.Text,{style:L,children:N}),e[14]=N,e[15]=O):O=e[15];e[16]===Symbol.for("react.memo_cache_sentinel")?(W=(0,c.css)(y.default.again),e[16]=W):W=e[16];e[17]===Symbol.for("react.memo_cache_sentinel")?(Y=(0,c.css)(y.default.againLabel),e[17]=Y):Y=e[17];e[18]!==w.replay?(G=(0,p.jsx)(l.default,{role:"button",onPress:B,style:W,children:(0,p.jsx)(u.Text,{as:"box",style:Y,children:w.replay})}),e[18]=w.replay,e[19]=G):G=e[19];e[20]!==G||e[21]!==I||e[22]!==O?(J=(0,p.jsxs)(n.default,{ref:R,style:F,children:[I,O,G]}),e[20]=G,e[21]=I,e[22]=O,e[23]=J):J=e[23];e[24]===Symbol.for("react.memo_cache_sentinel")?(K=(0,c.css)(y.default.found),e[24]=K):K=e[24];e[25]===Symbol.for("react.memo_cache_sentinel")?(Q=(0,c.css)(y.default.top),e[25]=Q):Q=e[25];e[26]!==j.list.title?(U=(0,p.jsx)(u.Heading,{level:3,id:"tips-list",children:j.list.title}),e[26]=j.list.title,e[27]=U):U=e[27];e[28]!==j.list.view?(V=(0,p.jsx)(u.Text,{as:"box",soft:!0,children:j.list.view}),e[28]=j.list.view,e[29]=V):V=e[29];e[30]!==U||e[31]!==V?(X=(0,p.jsxs)(n.default,{style:Q,children:[U,V]}),e[30]=U,e[31]=V,e[32]=X):X=e[32];const Z="awaited"===k&&y.default.awaited;let ee,te,se;e[33]!==Z?(ee=(0,c.css)(y.default.list,Z),e[33]=Z,e[34]=ee):ee=e[34];e[35]!==j.list.rows?(te=h.finds.map(e=>{const{id:t,emoji:s}=e;return(0,p.jsxs)(u.Slip,{id:t,role:"listitem",style:(0,c.css)(y.default.slip),children:[(0,p.jsx)(u.SlipTitle,{emoji:s,style:(0,c.css)(y.default.title),children:j.list.rows[t].title}),(0,p.jsx)(u.SlipDetail,{style:(0,c.css)(y.default.date),children:j.list.rows[t].date}),(0,p.jsx)(u.SlipDetail,{style:(0,c.css)(y.default.price),children:j.list.rows[t].price})]},t)}),e[35]=j.list.rows,e[36]=te):te=e[36];e[37]!==ee||e[38]!==te?(se=(0,p.jsx)(n.default,{ref:C,role:"list","aria-labelledby":"tips-list",style:ee,children:te}),e[37]=ee,e[38]=te,e[39]=se):se=e[39];const le="there"!==k&&y.default.listens;let re,ne,ie,oe,ae;e[40]!==le?(re=(0,c.css)(y.default.ben,le),e[40]=le,e[41]=re):re=e[41];e[42]===Symbol.for("react.memo_cache_sentinel")?(ne=(0,p.jsx)(u.Head,{of:"ben",view:"-720 -590 760 860",style:(0,c.css)(y.default.head)}),e[42]=ne):ne=e[42];e[43]!==re?(ie=(0,p.jsx)(n.default,{ref:H,style:re,children:ne}),e[43]=re,e[44]=ie):ie=e[44];e[45]!==X||e[46]!==se||e[47]!==ie?(oe=(0,p.jsxs)(n.default,{ref:v,style:K,children:[X,se,ie]}),e[45]=X,e[46]=se,e[47]=ie,e[48]=oe):oe=e[48];e[49]!==j||e[50]!==J||e[51]!==oe?(ae=(0,p.jsxs)(u.Stop,{id:"tips",texts:j,layout:"flipped",style:E,children:[J,oe]}),e[49]=j,e[50]=J,e[51]=oe,e[52]=ae):ae=e[52];return ae};var t=r(d[0]),s=r(d[1]),l=e(r(d[2])),n=e(r(d[3])),o=r(d[4]),c=r(d[5]),u=r(d[6]),f=r(d[7]),h=r(d[8]),y=e(r(d[9])),p=r(d[10]);const[x,_]=[900,420],S=.62*x,b=e=>e},208,[35,9,119,56,58,60,61,143,182,209,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "tips": "qgTWfa_tips",
    "sentence": "qgTWfa_sentence",
    "word": "qgTWfa_word",
    "again": "qgTWfa_again",
    "title": "qgTWfa_title",
    "date": "qgTWfa_date",
    "beforeComma": "qgTWfa_beforeComma",
    "awaited": "qgTWfa_awaited",
    "task": "qgTWfa_task",
    "price": "qgTWfa_price",
    "found": "qgTWfa_found",
    "top": "qgTWfa_top",
    "list": "qgTWfa_list",
    "ben": "qgTWfa_ben",
    "againLabel": "qgTWfa_againLabel",
    "listens": "qgTWfa_listens",
    "head": "qgTWfa_head",
    "slip": "qgTWfa_slip"
  }, {
    unstable_styles: {
      "tips": {
        "$$css": true,
        "_": "qgTWfa_tips"
      },
      "sentence": {
        "$$css": true,
        "_": "qgTWfa_sentence"
      },
      "word": {
        "$$css": true,
        "_": "qgTWfa_word"
      },
      "again": {
        "$$css": true,
        "_": "qgTWfa_again"
      },
      "title": {
        "$$css": true,
        "_": "qgTWfa_title"
      },
      "date": {
        "$$css": true,
        "_": "qgTWfa_date"
      },
      "beforeComma": {
        "$$css": true,
        "_": "qgTWfa_beforeComma"
      },
      "awaited": {
        "$$css": true,
        "_": "qgTWfa_awaited"
      },
      "task": {
        "$$css": true,
        "_": "qgTWfa_task"
      },
      "price": {
        "$$css": true,
        "_": "qgTWfa_price"
      },
      "found": {
        "$$css": true,
        "_": "qgTWfa_found"
      },
      "top": {
        "$$css": true,
        "_": "qgTWfa_top"
      },
      "list": {
        "$$css": true,
        "_": "qgTWfa_list"
      },
      "ben": {
        "$$css": true,
        "_": "qgTWfa_ben"
      },
      "againLabel": {
        "$$css": true,
        "_": "qgTWfa_againLabel"
      },
      "listens": {
        "$$css": true,
        "_": "qgTWfa_listens"
      },
      "head": {
        "$$css": true,
        "_": "qgTWfa_head"
      },
      "slip": {
        "$$css": true,
        "_": "qgTWfa_slip"
      }
    }
  }, {});
},209,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Together=function(){const e=(0,t.c)(97),b=(0,c.useTexts)();let j,p,S,T,k,v;e[0]!==b.together?(({recording:T,...k}=b.together),[j,p]=h.writers,S=k.page.times.at(-1),v=(0,c.fill)(k.page.toDos[1],{commented:k.comment.on}),e[0]=b.together,e[1]=j,e[2]=p,e[3]=S,e[4]=T,e[5]=k,e[6]=v):(j=e[1],p=e[2],S=e[3],T=e[4],k=e[5],v=e[6]);const w=v,D=(0,l.useRef)(null),R=(0,l.useRef)(null),H=(0,l.useRef)(null),O=(0,l.useRef)(null);let M;e[7]===Symbol.for("react.memo_cache_sentinel")?(M={scene:D,lines:R,words:H,comment:O},e[7]=M):M=e[7];const{letters:C,step:B}=(0,x.useWriting)(S,w,M);let F;e[8]===Symbol.for("react.memo_cache_sentinel")?(F=[!0,!1],e[8]=F):F=e[8];const[z,N]=(0,l.useState)(F);let P;e[9]!==z?(P=e=>t=>N(z.with(e,t)),e[9]=z,e[10]=P):P=e[10];const W=P;let q,A,E,G,I,J,K,L,Q,U,V,X,Y,Z,$,ee,te;e[11]===Symbol.for("react.memo_cache_sentinel")?(q=(0,o.css)(u.default.stop),e[11]=q):q=e[11];e[12]!==B?(A={step:B},e[12]=B,e[13]=A):A=e[13];e[14]===Symbol.for("react.memo_cache_sentinel")?(E=(0,o.css)(u.default.between),e[14]=E):E=e[14];e[15]===Symbol.for("react.memo_cache_sentinel")?(G=(0,y.jsx)(f.Head,{of:"ada",style:(0,o.css)(u.default.head,u.default.ada)}),e[15]=G):G=e[15];e[16]===Symbol.for("react.memo_cache_sentinel")?(I=(0,y.jsx)(f.Head,{of:"ben",facing:"left",style:(0,o.css)(u.default.head,u.default.ben)}),e[16]=I):I=e[16];e[17]===Symbol.for("react.memo_cache_sentinel")?(J=(0,o.css)(u.default.page,"on-slip"),e[17]=J):J=e[17];e[18]===Symbol.for("react.memo_cache_sentinel")?(K=(0,o.css)(u.default.title),e[18]=K):K=e[18];e[19]===Symbol.for("react.memo_cache_sentinel")?(L=(0,y.jsx)(f.Text,{as:"inline","aria-hidden":!0,style:(0,o.css)(u.default.emoji),children:h.emoji}),e[19]=L):L=e[19];e[20]!==k.page.title?(Q=(0,y.jsxs)(f.Heading,{level:3,size:"body",id:"party",style:K,children:[L,k.page.title]}),e[20]=k.page.title,e[21]=Q):Q=e[21];e[22]===Symbol.for("react.memo_cache_sentinel")?(U=(0,o.css)(u.default.part),e[22]=U):U=e[22];e[23]!==k.page.programme?(V=(0,y.jsx)(f.Heading,{level:4,style:U,children:k.page.programme}),e[23]=k.page.programme,e[24]=V):V=e[24];e[25]!==j||e[26]!==S||e[27]!==C[0]||e[28]!==k.page.times?(X=h.times.map((e,t)=>(0,y.jsxs)(s.default,{role:"listitem",style:(0,o.css)(u.default.entry),children:[(0,y.jsx)(f.Text,{as:"box",soft:!0,style:(0,o.css)(u.default.clock),children:(0,y.jsx)("time",{dateTime:e,children:e})}),(0,y.jsx)(f.Text,{as:"box",style:(0,o.css)(u.default.line),children:t<h.times.length-1?k.page.times[t]:(0,y.jsx)(_,{by:j,text:S,letters:C[0]})})]},e)),e[25]=j,e[26]=S,e[27]=C[0],e[28]=k.page.times,e[29]=X):X=e[29];e[30]!==X?(Y=(0,y.jsx)(s.default,{role:"list",children:X}),e[30]=X,e[31]=Y):Y=e[31];e[32]===Symbol.for("react.memo_cache_sentinel")?(Z=(0,o.css)(u.default.rain),e[32]=Z):Z=e[32];e[33]!==k.page.rain?($=(0,y.jsx)(f.Text,{soft:!0,style:Z,children:k.page.rain}),e[33]=k.page.rain,e[34]=$):$=e[34];e[35]===Symbol.for("react.memo_cache_sentinel")?(ee=(0,o.css)(u.default.part),e[35]=ee):ee=e[35];e[36]!==k.page.toDo?(te=(0,y.jsx)(f.Heading,{level:4,style:ee,children:k.page.toDo}),e[36]=k.page.toDo,e[37]=te):te=e[37];const le=z[0];let se;e[38]!==W?(se=W(0),e[38]=W,e[39]=se):se=e[39];const ne=z[0]&&u.default.done;let ae,ce,oe;e[40]!==ne?(ae=(0,o.css)(u.default.line,ne),e[40]=ne,e[41]=ae):ae=e[41];e[42]!==k.page.toDos[0]||e[43]!==ae?(ce=(0,y.jsx)(f.Text,{as:"box",style:ae,children:k.page.toDos[0]}),e[42]=k.page.toDos[0],e[43]=ae,e[44]=ce):ce=e[44];e[45]!==j||e[46]!==z[0]||e[47]!==se||e[48]!==ce?(oe=(0,y.jsx)(s.default,{role:"listitem",children:(0,y.jsx)(f.Tick,{by:j,checked:le,onChange:se,children:ce})}),e[45]=j,e[46]=z[0],e[47]=se,e[48]=ce,e[49]=oe):oe=e[49];const re=z[1];let ie;e[50]!==W?(ie=W(1),e[50]=W,e[51]=ie):ie=e[51];const me=z[1]&&u.default.done;let de,fe,he,ue,xe,ge,ye,be,je,pe,Se,Te,ke,ve,we,De;e[52]!==me?(de=(0,o.css)(u.default.line,me),e[52]=me,e[53]=de):de=e[53];e[54]!==p||e[55]!==w||e[56]!==C[1]||e[57]!==k.comment.on?(fe=(0,y.jsx)(_,{by:p,text:w,letters:C[1],mark:k.comment.on,markRef:H}),e[54]=p,e[55]=w,e[56]=C[1],e[57]=k.comment.on,e[58]=fe):fe=e[58];e[59]!==de||e[60]!==fe?(he=(0,y.jsx)(f.Text,{as:"box",style:de,children:fe}),e[59]=de,e[60]=fe,e[61]=he):he=e[61];e[62]!==p||e[63]!==w||e[64]!==z[1]||e[65]!==ie||e[66]!==he?(ue=(0,y.jsx)(s.default,{role:"listitem",children:(0,y.jsx)(f.Tick,{by:p,checked:re,onChange:ie,label:w,children:he})}),e[62]=p,e[63]=w,e[64]=z[1],e[65]=ie,e[66]=he,e[67]=ue):ue=e[67];e[68]!==oe||e[69]!==ue?(xe=(0,y.jsxs)(s.default,{role:"list",children:[oe,ue]}),e[68]=oe,e[69]=ue,e[70]=xe):xe=e[70];e[71]===Symbol.for("react.memo_cache_sentinel")?(ge=(0,o.css)(u.default.comment),e[71]=ge):ge=e[71];e[72]===Symbol.for("react.memo_cache_sentinel")?(ye=(0,y.jsx)(f.SmallHead,{of:h.commentBy,facing:"left",style:(0,o.css)(u.default.face)}),e[72]=ye):ye=e[72];e[73]===Symbol.for("react.memo_cache_sentinel")?(be=(0,y.jsx)(f.Text,{as:"box",style:(0,o.css)(u.default.by),children:n.nameOf[h.commentBy]}),e[73]=be):be=e[73];e[74]===Symbol.for("react.memo_cache_sentinel")?(je=(0,o.css)(u.default.said),e[74]=je):je=e[74];e[75]!==k.comment.text?(pe=(0,y.jsxs)(s.default,{ref:O,style:ge,children:[ye,be,(0,y.jsx)(f.Text,{as:"box",style:je,children:k.comment.text})]}),e[75]=k.comment.text,e[76]=pe):pe=e[76];e[77]!==Y||e[78]!==$||e[79]!==te||e[80]!==xe||e[81]!==pe?(Se=(0,y.jsxs)(s.default,{ref:R,children:[Y,$,te,xe,pe]}),e[77]=Y,e[78]=$,e[79]=te,e[80]=xe,e[81]=pe,e[82]=Se):Se=e[82];e[83]===Symbol.for("react.memo_cache_sentinel")?(Te=(0,o.css)(u.default.foot),e[83]=Te):Te=e[83];e[84]!==T?(ke=(0,y.jsx)(s.default,{style:Te,children:(0,y.jsx)(f.Recording,{clip:"together",...T})}),e[84]=T,e[85]=ke):ke=e[85];e[86]!==Q||e[87]!==V||e[88]!==Se||e[89]!==ke?(ve=(0,y.jsxs)(s.default,{role:"article","aria-labelledby":"party",style:J,children:[Q,V,Se,ke]}),e[86]=Q,e[87]=V,e[88]=Se,e[89]=ke,e[90]=ve):ve=e[90];e[91]!==ve||e[92]!==A?(we=(0,y.jsxs)(s.default,{ref:D,dataSet:A,style:E,children:[G,I,ve]}),e[91]=ve,e[92]=A,e[93]=we):we=e[93];e[94]!==k||e[95]!==we?(De=(0,y.jsx)(f.Stop,{id:"together",texts:k,layout:"above",style:q,children:we}),e[94]=k,e[95]=we,e[96]=De):De=e[96];return De};var t=r(d[0]),l=r(d[1]),s=e(r(d[2])),n=r(d[3]),c=r(d[4]),o=r(d[5]),f=r(d[6]),h=r(d[7]),u=e(r(d[8])),x=r(d[9]),y=r(d[10]);function _(e){const l=(0,t.c)(31),{by:s,text:h,letters:x,mark:_,markRef:b}=e,j=void 0===_?"":_,p=(0,c.useTexts)().together;let S;l[0]!==j||l[1]!==h?(S=j?h.indexOf(j):h.length,l[0]=j,l[1]=h,l[2]=S):S=l[2];const T=S,k=n.nameOf[s],v=n.nameOf[s];let w,D;l[3]!==p.writing||l[4]!==v?(w=(0,c.fill)(p.writing,{name:v}),l[3]=p.writing,l[4]=v,l[5]=w):w=l[5],l[6]!==s||l[7]!==k||l[8]!==w?(D=(0,y.jsx)(f.Cursor,{of:s,name:k,label:w}),l[6]=s,l[7]=k,l[8]=w,l[9]=D):D=l[9];const R=D;let H;l[10]!==R||l[11]!==x||l[12]!==h?(H=(e,t)=>{const l=Math.min(Math.max(x,e),t);return(0,y.jsxs)(y.Fragment,{children:[h.slice(e,l),x>=e&&l<t?R:null,l<t?(0,y.jsx)(f.Text,{as:"inline",style:(0,o.css)(u.default.rest),children:h.slice(l,t)}):null]})},l[10]=R,l[11]=x,l[12]=h,l[13]=H):H=l[13];const O=H;let M,C;l[14]!==T||l[15]!==O?(M=O(0,T),l[14]=T,l[15]=O,l[16]=M):M=l[16],l[17]!==T||l[18]!==j||l[19]!==b||l[20]!==O?(C=j?(0,y.jsx)("mark",{ref:b,className:u.default.commented,children:O(T,T+j.length)}):null,l[17]=T,l[18]=j,l[19]=b,l[20]=O,l[21]=C):C=l[21];const B=T+j.length;let F;l[22]!==O||l[23]!==B||l[24]!==h.length?(F=O(B,h.length),l[22]=O,l[23]=B,l[24]=h.length,l[25]=F):F=l[25];const z=x>=h.length?R:null;let N;return l[26]!==F||l[27]!==z||l[28]!==M||l[29]!==C?(N=(0,y.jsxs)(y.Fragment,{children:[M,C,F,z]}),l[26]=F,l[27]=z,l[28]=M,l[29]=C,l[30]=N):N=l[30],N}},210,[35,9,56,185,58,60,61,183,211,212,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "between": "u6Fx8G_between",
    "page": "u6Fx8G_page",
    "face": "u6Fx8G_face",
    "clock": "u6Fx8G_clock",
    "stop": "u6Fx8G_stop",
    "rest": "u6Fx8G_rest",
    "commented": "u6Fx8G_commented",
    "ben": "u6Fx8G_ben",
    "by": "u6Fx8G_by",
    "done": "u6Fx8G_done",
    "title": "u6Fx8G_title",
    "head": "u6Fx8G_head",
    "part": "u6Fx8G_part",
    "ada": "u6Fx8G_ada",
    "foot": "u6Fx8G_foot",
    "said": "u6Fx8G_said",
    "entry": "u6Fx8G_entry",
    "comment": "u6Fx8G_comment",
    "line": "u6Fx8G_line",
    "rain": "u6Fx8G_rain",
    "emoji": "u6Fx8G_emoji"
  }, {
    unstable_styles: {
      "between": {
        "$$css": true,
        "_": "u6Fx8G_between"
      },
      "page": {
        "$$css": true,
        "_": "u6Fx8G_page"
      },
      "face": {
        "$$css": true,
        "_": "u6Fx8G_face"
      },
      "clock": {
        "$$css": true,
        "_": "u6Fx8G_clock"
      },
      "stop": {
        "$$css": true,
        "_": "u6Fx8G_stop"
      },
      "rest": {
        "$$css": true,
        "_": "u6Fx8G_rest"
      },
      "commented": {
        "$$css": true,
        "_": "u6Fx8G_commented"
      },
      "ben": {
        "$$css": true,
        "_": "u6Fx8G_ben"
      },
      "by": {
        "$$css": true,
        "_": "u6Fx8G_by"
      },
      "done": {
        "$$css": true,
        "_": "u6Fx8G_done"
      },
      "title": {
        "$$css": true,
        "_": "u6Fx8G_title"
      },
      "head": {
        "$$css": true,
        "_": "u6Fx8G_head"
      },
      "part": {
        "$$css": true,
        "_": "u6Fx8G_part"
      },
      "ada": {
        "$$css": true,
        "_": "u6Fx8G_ada"
      },
      "foot": {
        "$$css": true,
        "_": "u6Fx8G_foot"
      },
      "said": {
        "$$css": true,
        "_": "u6Fx8G_said"
      },
      "entry": {
        "$$css": true,
        "_": "u6Fx8G_entry"
      },
      "comment": {
        "$$css": true,
        "_": "u6Fx8G_comment"
      },
      "line": {
        "$$css": true,
        "_": "u6Fx8G_line"
      },
      "rain": {
        "$$css": true,
        "_": "u6Fx8G_rain"
      },
      "emoji": {
        "$$css": true,
        "_": "u6Fx8G_emoji"
      }
    }
  }, {});
},211,[]);
__d(function(g,r,i,_a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.useWriting=function(a,w,p){const S=(0,t.c)(8),{scene:h,lines:_,words:v,comment:b}=p,[k,y]=(0,n.useState)(u);let M,P;S[0]!==b||S[1]!==a||S[2]!==_||S[3]!==h||S[4]!==w||S[5]!==v?(M=()=>{if((0,s.prefersStill)())return;const[t,n]=[(0,c.strokes)(a,300),(0,c.strokes)(w,1e3)],p=Math.max(...t,...n)+550,S=[...new Set([...t,...n,p])].toSorted(l);let k;const M=()=>{for(const t of P)t();clearTimeout(k)},P=[(0,s.whenSeen)(h.current,()=>y(f),{share:0}),(0,s.whenSeen)(_.current,()=>{const s=performance.now(),f=(t,n)=>{k=setTimeout(n,s+t-performance.now())},l=s=>{const[a,...w]=s;void 0!==a?f(a,()=>{y({letters:[(0,c.written)(t,a),(0,c.written)(n,a)],step:a<p?"writing":"commented"}),l(w)}):f(p+500,()=>{y(u),(0,o.flyFrom)(b.current,v.current.getBoundingClientRect(),{duration:720})})};l(S)},{share:.8}),(0,s.beforePrint)(()=>{M(),y(u)})];return M},P=[a,w,h,_,v,b],S[0]=b,S[1]=a,S[2]=_,S[3]=h,S[4]=w,S[5]=v,S[6]=M,S[7]=P):(M=S[6],P=S[7]);return(0,n.useEffect)(M,P),k};var t=r(d[0]),n=r(d[1]),o=r(d[2]),s=r(d[3]),c=r(d[4]);const u={letters:[1/0,1/0],step:'done'},f={letters:[0,0],step:'writing'};function l(t,n){return t-n}},212,[35,9,61,143,213]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.strokes=function(t,n){let o=n;return Array.from(t,(t,n)=>(o+=(' '===t?130:52)+37*n%7*13,o))},Object.defineProperty(e,"written",{enumerable:!0,get:function(){return t}});const t=(t,n)=>t.filter(t=>t<=n).length},213,[]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Walk=function(){const e=(0,s.useTexts)().walk,[x,j]=(0,l.useState)([...o.before,o.clara]),[y,b]=(0,l.useState)(null),[S,w]=(0,l.useState)(String(o.clara.people)),[k,v]=(0,l.useState)(o.clara.lunch),[T,C]=(0,l.useState)(!1),[N,R]=(0,l.useState)(null),[H,_]=(0,l.useState)(!1),[$,q]=(0,l.useState)(0),[z,D]=(0,l.useState)(''),[B,E]=(0,l.useState)(o.clara.name),F=(0,l.useRef)(null),L=(0,l.useRef)(null),M=(0,l.useRef)(null),P=(0,l.useRef)(null),I=(0,l.useRef)(void 0),V=x.at(-1),A=T?'':o.clara.name.slice(0,N??void 0),K=null!==N;(0,l.useLayoutEffect)(()=>{if(0===$)return;const e=p(P.current).lastElementChild;z&&e.scrollIntoView({block:'nearest',behavior:(0,c.prefersStill)()?'auto':'smooth'});const l=(0,u.slipFrom)(e,L.current.getBoundingClientRect(),{duration:820});return()=>l?.cancel()},[$,z]),(0,l.useEffect)(()=>{const e=()=>p(F.current).getBoundingClientRect();if((0,c.prefersStill)()||e().top<window.innerHeight)return;const l=[],t=(e,t)=>l.push(setTimeout(t,e)),s=()=>{for(const e of u)e();for(const e of l)clearTimeout(e)},n=()=>{s(),_(!1),R(null),q(e=>e+1)},u=[(0,c.beforePrint)(()=>{s(),R(null)}),(0,c.whenSeen)(F.current,()=>R(0),{share:0}),(0,c.whenSeen)(F.current,()=>{const e=o.clara.name.length;for(let l=1;l<=e;l++)t(130*l,()=>R(l));t(130*e+450,()=>_(!0)),t(130*e+650,n)},{share:.75,after:300}),(0,c.whenSeen)(P.current,()=>e().top<0&&n(),{share:.4})];return I.current=s,s},[]);const O=()=>{I.current?.(),_(!1),R(null),E(null)};return(0,h.jsxs)(u.Stop,{id:"walk",texts:e,small:"scene",style:(0,n.css)(f.default.walk),children:[(0,h.jsx)(t.default,{style:(0,n.css)(f.default.guest),children:(0,h.jsx)(u.Head,{of:"guest",lean:9,view:"-700 -720 860 1520",style:(0,n.css)(f.default.head)})}),(0,h.jsx)(u.Phone,{ref:F,label:e.phone,style:(0,n.css)(f.default.phone),children:(0,h.jsxs)("form",{method:"dialog",className:`on-slip ${f.default.form}`,"aria-labelledby":"walk-form",onSubmit:l=>{l.preventDefault(),O();const t=(y??o.clara.name).trim();j(e=>[...e.filter(e=>e.name!==t||o.before.includes(e)),{id:Math.max(...e.map(({id:e})=>e))+1,name:t,people:Number(S),lunch:k}]),E(t),D((0,s.fill)(e.sent,{name:t})),q(e=>e+1),M.current?.focus({preventScroll:!0})},children:[(0,h.jsx)(u.Heading,{level:3,size:"body",id:"walk-form",children:e.form.title}),(0,h.jsx)(u.Text,{size:"small",soft:!0,children:e.form.text}),(0,h.jsxs)("label",{className:f.default.question,children:[(0,h.jsx)("span",{children:e.form.fields.name}),(0,h.jsx)("input",{ref:L,className:K&&N>0?`${f.default.field} ${f.default.typing}`:f.default.field,value:y??A,required:!0,pattern:".*\\S.*",title:e.form.fields.name,maxLength:60,autoComplete:"off",enterKeyHint:"send",onChange:e=>{E(null),b(e.target.value)},onFocus:e=>{e.target.scrollIntoView({block:'nearest'}),O(),C(!0)},onBlur:()=>C(!1)})]}),(0,h.jsxs)("label",{className:f.default.question,children:[(0,h.jsx)("span",{children:e.form.fields.people}),(0,h.jsx)("input",{className:f.default.field,type:"number",min:1,max:20,value:S,required:!0,autoComplete:"off",onFocus:O,onChange:e=>{E(null),w(e.target.value)}})]}),(0,h.jsx)(u.Tick,{checked:k,onChange:e=>{O(),v(e)},children:(0,h.jsx)(u.Text,{as:"box",style:(0,n.css)(f.default.lunchLabel),children:e.form.fields.lunch})}),(0,h.jsx)("button",{ref:M,type:"submit",className:H?`${f.default.send} ${f.default.pressed}`:f.default.send,children:e.form.send}),(0,h.jsx)(u.Text,{as:"box",style:(0,n.css)(f.default.thanks,(K||null===B)&&f.default.waiting),children:(0,s.fill)(e.form.thanks,{name:(B??o.clara.name).split(' ')[0]})})]})}),(0,h.jsxs)(t.default,{style:(0,n.css)(f.default.desk),children:[(0,h.jsxs)(t.default,{style:(0,n.css)(f.default.top),children:[(0,h.jsx)(u.SmallHead,{of:"ben",style:(0,n.css)(f.default.ben)}),(0,h.jsxs)(t.default,{children:[(0,h.jsx)(u.Text,{as:"box",size:"small",soft:!0,children:e.desk}),(0,h.jsx)(u.Heading,{level:3,id:"walk-list",style:(0,n.css)(f.default.listName),children:e.list.title})]})]}),(0,h.jsx)(t.default,{ref:P,role:"list","aria-labelledby":"walk-list",style:(0,n.css)(f.default.list,K&&f.default.oneAwaited),children:x.map(({id:l,name:t,people:c,lunch:o})=>(0,h.jsxs)(u.Slip,{id:String(l),role:"listitem",tone:l===V.id?'done':'plain',style:(0,n.css)(f.default.row),children:[(0,h.jsx)(u.SlipTitle,{style:(0,n.css)(f.default.name),children:t}),(0,h.jsx)(u.SlipDetail,{style:(0,n.css)(f.default.people),children:1===c?e.list.person:(0,s.fill)(e.list.people,{count:c})}),(0,h.jsx)(u.SlipDetail,{style:(0,n.css)(f.default.lunch),children:o?e.list.lunch:''}),(0,h.jsx)(u.SlipDetail,{style:(0,n.css)(f.default.new),children:l===V.id?e.added:''})]},l))}),(0,h.jsx)(u.Text,{size:"small",soft:!0,style:(0,n.css)(f.default.stays),children:e.stays}),(0,h.jsx)(u.Text,{as:"box",role:"status",style:(0,n.css)('unseen'),children:z})]})]})};var l=r(d[0]),t=e(r(d[1])),s=r(d[2]),n=r(d[3]),u=r(d[4]),c=r(d[5]),o=r(d[6]),f=e(r(d[7])),h=r(d[8]);const p=e=>e},214,[9,56,58,60,61,143,215,216,15]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"before",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"clara",{enumerable:!0,get:function(){return t}});const n=[{id:1,name:'Jonas',people:1,lunch:!1},{id:2,name:'Edda',people:3,lunch:!0}],t={id:3,name:'Clara',people:2,lunch:!0}},215,[]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "waiting": "sMkmrW_waiting",
    "guest": "sMkmrW_guest",
    "row": "sMkmrW_row",
    "field": "sMkmrW_field",
    "desk": "sMkmrW_desk",
    "walk": "sMkmrW_walk",
    "lunchLabel": "sMkmrW_lunchLabel",
    "head": "sMkmrW_head",
    "pressed": "sMkmrW_pressed",
    "list": "sMkmrW_list",
    "oneAwaited": "sMkmrW_oneAwaited",
    "new": "sMkmrW_new",
    "people": "sMkmrW_people",
    "stays": "sMkmrW_stays",
    "typing": "sMkmrW_typing",
    "name": "sMkmrW_name",
    "send": "sMkmrW_send",
    "listName": "sMkmrW_listName",
    "phone": "sMkmrW_phone",
    "lunch": "sMkmrW_lunch",
    "question": "sMkmrW_question",
    "form": "sMkmrW_form",
    "thanks": "sMkmrW_thanks",
    "top": "sMkmrW_top",
    "ben": "sMkmrW_ben"
  }, {
    unstable_styles: {
      "waiting": {
        "$$css": true,
        "_": "sMkmrW_waiting"
      },
      "guest": {
        "$$css": true,
        "_": "sMkmrW_guest"
      },
      "row": {
        "$$css": true,
        "_": "sMkmrW_row"
      },
      "field": {
        "$$css": true,
        "_": "sMkmrW_field"
      },
      "desk": {
        "$$css": true,
        "_": "sMkmrW_desk"
      },
      "walk": {
        "$$css": true,
        "_": "sMkmrW_walk"
      },
      "lunchLabel": {
        "$$css": true,
        "_": "sMkmrW_lunchLabel"
      },
      "head": {
        "$$css": true,
        "_": "sMkmrW_head"
      },
      "pressed": {
        "$$css": true,
        "_": "sMkmrW_pressed"
      },
      "list": {
        "$$css": true,
        "_": "sMkmrW_list"
      },
      "oneAwaited": {
        "$$css": true,
        "_": "sMkmrW_oneAwaited"
      },
      "new": {
        "$$css": true,
        "_": "sMkmrW_new"
      },
      "people": {
        "$$css": true,
        "_": "sMkmrW_people"
      },
      "stays": {
        "$$css": true,
        "_": "sMkmrW_stays"
      },
      "typing": {
        "$$css": true,
        "_": "sMkmrW_typing"
      },
      "name": {
        "$$css": true,
        "_": "sMkmrW_name"
      },
      "send": {
        "$$css": true,
        "_": "sMkmrW_send"
      },
      "listName": {
        "$$css": true,
        "_": "sMkmrW_listName"
      },
      "phone": {
        "$$css": true,
        "_": "sMkmrW_phone"
      },
      "lunch": {
        "$$css": true,
        "_": "sMkmrW_lunch"
      },
      "question": {
        "$$css": true,
        "_": "sMkmrW_question"
      },
      "form": {
        "$$css": true,
        "_": "sMkmrW_form"
      },
      "thanks": {
        "$$css": true,
        "_": "sMkmrW_thanks"
      },
      "top": {
        "$$css": true,
        "_": "sMkmrW_top"
      },
      "ben": {
        "$$css": true,
        "_": "sMkmrW_ben"
      }
    }
  }, {});
},216,[]);
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.glideToLinks=function(){const{style:n}=document.documentElement;let o;const c=c=>{const s=c.target.closest('a[href^="#"]'),l=s&&document.getElementById(s.getAttribute('href').slice(1));!l||(0,t.prefersStill)()||Math.abs(l.getBoundingClientRect().top)>2.5*window.innerHeight||(n.scrollBehavior='smooth',clearTimeout(o),o=setTimeout(()=>n.scrollBehavior='',300))};return document.addEventListener('click',c),()=>document.removeEventListener('click',c)},e.arriveBeforePrint=function(){return window.addEventListener('beforeprint',n),()=>window.removeEventListener('beforeprint',n)};var t=r(d[0]);const n=()=>{for(const t of document.getAnimations())t.effect?.getComputedTiming().endTime!==1/0&&t.finish()}},217,[143]);
__d(function(g,r,i,a,m,_e,d){"use strict";function e(e){return e&&e.__esModule?e:{default:e}}Object.defineProperty(_e,'__esModule',{value:!0}),_e.Header=function(){const e=(0,t.c)(88),n=(0,c.useTexts)();let _,x,p;e[0]!==n?(({page:p,day:_,...x}=n),e[0]=n,e[1]=_,e[2]=x,e[3]=p):(_=e[1],x=e[2],p=e[3]);const L="de"===(0,c.useLocale)()?"en":"de",S=b(),j=null!==S&&"opening"!==S.id;let v,q,w,T,I,$,M,O,P,A,D,E,H;if(e[4]!==_.hours||e[5]!==S||e[6]!==j||e[7]!==p.home||e[8]!==p.skip){let t;e[20]!==S?.id?(t=e=>{const{id:t}=e;return t===S?.id},e[20]=S?.id,e[21]=t):t=e[21];const n=o.stops.some(t);w=s.default,P="banner";const c=j&&y.default.slim,u=`tone-${j?S.tone:"morning"}`;let b;e[22]!==c||e[23]!==u?(A=(0,h.css)(y.default.header,c,u),e[22]=c,e[23]=u,e[24]=A):A=e[24],e[25]===Symbol.for("react.memo_cache_sentinel")?(b=(0,h.css)(y.default.skip,"on-slip"),e[25]=b):b=e[25],e[26]!==p.skip?(D=(0,k.jsx)(f.Link,{href:"#content",style:b,children:p.skip}),e[26]=p.skip,e[27]=D):D=e[27],q=s.default,e[28]===Symbol.for("react.memo_cache_sentinel")?(M=(0,h.css)(y.default.bar),e[28]=M):M=e[28];const x=p.home;let L,E,H,W;e[29]===Symbol.for("react.memo_cache_sentinel")?(L=(0,h.css)(y.default.brand),e[29]=L):L=e[29],e[30]===Symbol.for("react.memo_cache_sentinel")?(E=(0,l.inSite)("/media/logo-120.webp"),e[30]=E):E=e[30],e[31]===Symbol.for("react.memo_cache_sentinel")?(H=(0,k.jsx)(f.Picture,{src:E,alt:"",width:40,height:40,eager:!0,style:(0,h.css)(y.default.logo)}),e[31]=H):H=e[31],e[32]===Symbol.for("react.memo_cache_sentinel")?(W=(0,k.jsx)(f.Text,{as:"inline",style:(0,h.css)(y.default.name),children:"Whispmind"}),e[32]=W):W=e[32],e[33]!==p.home?(O=(0,k.jsxs)(f.Link,{href:"#opening",kind:"quiet","aria-label":x,style:L,children:[H,W]}),e[33]=p.home,e[34]=O):O=e[34],v=s.default,T="navigation",I=_.hours,$=(0,h.css)(y.default.hours,n&&y.default.inTheDay),e[4]=_.hours,e[5]=S,e[6]=j,e[7]=p.home,e[8]=p.skip,e[9]=v,e[10]=q,e[11]=w,e[12]=T,e[13]=I,e[14]=$,e[15]=M,e[16]=O,e[17]=P,e[18]=A,e[19]=D}else v=e[9],q=e[10],w=e[11],T=e[12],I=e[13],$=e[14],M=e[15],O=e[16],P=e[17],A=e[18],D=e[19];e[35]!==S?.id||e[36]!==x?(E=o.stops.map(e=>{const{id:t,time:n}=e;return(0,k.jsx)(f.Link,{href:`#${t}`,kind:"quiet","aria-current":t===S?.id||void 0,"aria-label":`${n} ${x[t].title}`,style:(0,h.css)(y.default.hour),children:n},t)}),e[35]=S?.id,e[36]=x,e[37]=E):E=e[37];e[38]!==v||e[39]!==T||e[40]!==I||e[41]!==$||e[42]!==E?(H=(0,k.jsx)(v,{role:T,"aria-label":I,style:$,children:E}),e[38]=v,e[39]=T,e[40]=I,e[41]=$,e[42]=E,e[43]=H):H=e[43];const W=p.navigation;let z,B,C,F,G,J,K;e[44]===Symbol.for("react.memo_cache_sentinel")?(z=(0,h.css)(y.default.links),e[44]=z):z=e[44];e[45]===Symbol.for("react.memo_cache_sentinel")?(B=(0,h.css)(y.default.link,y.default.wide),e[45]=B):B=e[45];e[46]!==p.links.day?(C=(0,k.jsx)(f.Link,{href:"#tips",kind:"quiet",style:B,children:p.links.day}),e[46]=p.links.day,e[47]=C):C=e[47];e[48]===Symbol.for("react.memo_cache_sentinel")?(F=(0,h.css)(y.default.link,y.default.roomy),e[48]=F):F=e[48];e[49]!==p.links.functions?(G=(0,k.jsx)(f.Link,{href:"#functions",kind:"quiet",style:F,children:p.links.functions}),e[49]=p.links.functions,e[50]=G):G=e[50];e[51]===Symbol.for("react.memo_cache_sentinel")?(J=(0,h.css)(y.default.link),e[51]=J):J=e[51];e[52]!==p.links.start?(K=(0,k.jsx)(f.Link,{href:"#start",kind:"quiet",style:J,children:p.links.start}),e[52]=p.links.start,e[53]=K):K=e[53];const N=j?S.id:"";let Q;e[54]!==L||e[55]!==N?(Q=(0,u.languageLink)(L,N),e[54]=L,e[55]=N,e[56]=Q):Q=e[56];const R=p.otherLanguage.label;let U,V,X,Y,Z,ee,te,ne,se;e[57]===Symbol.for("react.memo_cache_sentinel")?(U=(0,h.css)(y.default.link),e[57]=U):U=e[57];e[58]===Symbol.for("react.memo_cache_sentinel")?(V=(0,h.css)(y.default.long),e[58]=V):V=e[58];e[59]!==p.otherLanguage.name?(X=(0,k.jsx)(f.Text,{as:"inline",style:V,children:p.otherLanguage.name}),e[59]=p.otherLanguage.name,e[60]=X):X=e[60];e[61]===Symbol.for("react.memo_cache_sentinel")?(Y=(0,h.css)(y.default.short),e[61]=Y):Y=e[61];e[62]!==p.otherLanguage.short?(Z=(0,k.jsx)(f.Text,{as:"inline",style:Y,children:p.otherLanguage.short}),e[62]=p.otherLanguage.short,e[63]=Z):Z=e[63];e[64]!==L||e[65]!==p.otherLanguage.label||e[66]!==Q||e[67]!==X||e[68]!==Z?(ee=(0,k.jsxs)(f.Link,{href:Q,kind:"quiet",lang:L,"aria-label":R,style:U,children:[X,Z]}),e[64]=L,e[65]=p.otherLanguage.label,e[66]=Q,e[67]=X,e[68]=Z,e[69]=ee):ee=e[69];e[70]!==p.navigation||e[71]!==C||e[72]!==G||e[73]!==K||e[74]!==ee?(te=(0,k.jsxs)(s.default,{role:"navigation","aria-label":W,style:z,children:[C,G,K,ee]}),e[70]=p.navigation,e[71]=C,e[72]=G,e[73]=K,e[74]=ee,e[75]=te):te=e[75];e[76]!==q||e[77]!==H||e[78]!==te||e[79]!==M||e[80]!==O?(ne=(0,k.jsxs)(q,{style:M,children:[O,H,te]}),e[76]=q,e[77]=H,e[78]=te,e[79]=M,e[80]=O,e[81]=ne):ne=e[81];e[82]!==w||e[83]!==ne||e[84]!==P||e[85]!==A||e[86]!==D?(se=(0,k.jsxs)(w,{role:P,style:A,children:[D,ne]}),e[82]=w,e[83]=ne,e[84]=P,e[85]=A,e[86]=D,e[87]=se):se=e[87];return se};var t=r(d[0]),n=r(d[1]),s=e(r(d[2])),l=r(d[3]),o=r(d[4]),c=r(d[5]),u=r(d[6]),h=r(d[7]),f=r(d[8]),y=e(r(d[9])),k=r(d[10]);const _={id:'ending',tone:'noon'};function b(){const e=(0,t.c)(2),[s,l]=(0,n.useState)(null),[o,c]=(0,n.useState)(!1);let u,h;return e[0]===Symbol.for("react.memo_cache_sentinel")?(u=()=>{const e=[...document.querySelectorAll("[data-tone]")],t=new Set,n=new IntersectionObserver(n=>{for(const{isIntersecting:e,target:s}of n)t[e?"add":"delete"](s);const s=e.findLast(e=>t.has(e));s&&l({id:s.closest("[id]").id,tone:s.dataset.tone})},{rootMargin:"-3% 0px -96% 0px"});for(const t of e)n.observe(t);const s=new IntersectionObserver(e=>c(e.at(-1).isIntersecting),{threshold:.99});return s.observe(e.at(-1)),()=>{n.disconnect(),s.disconnect()}},h=[],e[0]=u,e[1]=h):(u=e[0],h=e[1]),(0,n.useEffect)(u,h),o?_:s}},218,[35,9,56,57,159,58,59,60,61,219,15]);
__d(function (global, require, _$$_IMPORT_DEFAULT, _$$_IMPORT_ALL, module, exports, dependencyMap) {
  module.exports = Object.assign({
    "hours": "pe9LhG_hours",
    "roomy": "pe9LhG_roomy",
    "brand": "pe9LhG_brand",
    "arrive": "pe9LhG_arrive",
    "slim": "pe9LhG_slim",
    "links": "pe9LhG_links",
    "long": "pe9LhG_long",
    "header": "pe9LhG_header",
    "inTheDay": "pe9LhG_inTheDay",
    "logo": "pe9LhG_logo",
    "wide": "pe9LhG_wide",
    "short": "pe9LhG_short",
    "bar": "pe9LhG_bar",
    "skip": "pe9LhG_skip",
    "name": "pe9LhG_name",
    "hour": "pe9LhG_hour",
    "link": "pe9LhG_link"
  }, {
    unstable_styles: {
      "hours": {
        "$$css": true,
        "_": "pe9LhG_hours"
      },
      "roomy": {
        "$$css": true,
        "_": "pe9LhG_roomy"
      },
      "brand": {
        "$$css": true,
        "_": "pe9LhG_brand"
      },
      "arrive": {
        "$$css": true,
        "_": "pe9LhG_arrive"
      },
      "slim": {
        "$$css": true,
        "_": "pe9LhG_slim"
      },
      "links": {
        "$$css": true,
        "_": "pe9LhG_links"
      },
      "long": {
        "$$css": true,
        "_": "pe9LhG_long"
      },
      "header": {
        "$$css": true,
        "_": "pe9LhG_header"
      },
      "inTheDay": {
        "$$css": true,
        "_": "pe9LhG_inTheDay"
      },
      "logo": {
        "$$css": true,
        "_": "pe9LhG_logo"
      },
      "wide": {
        "$$css": true,
        "_": "pe9LhG_wide"
      },
      "short": {
        "$$css": true,
        "_": "pe9LhG_short"
      },
      "bar": {
        "$$css": true,
        "_": "pe9LhG_bar"
      },
      "skip": {
        "$$css": true,
        "_": "pe9LhG_skip"
      },
      "name": {
        "$$css": true,
        "_": "pe9LhG_name"
      },
      "hour": {
        "$$css": true,
        "_": "pe9LhG_hour"
      },
      "link": {
        "$$css": true,
        "_": "pe9LhG_link"
      }
    }
  }, {});
},219,[]);