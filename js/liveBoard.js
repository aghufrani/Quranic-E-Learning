// Only the active page is shared. Each field is independently replaceable,
// including empty arrays after undo. Audio and attachments stay on Drive.
export function boardFields(s, data) {
  const visible = s.showAnnotationsOnStudent !== false;
  const showInk = s.showInkOnStudent !== false;
  const showMasks = s.showMasksOnStudent !== false;
  const ink = showInk ? data?.strokes || [] : [];
  const pins = visible && !s.hidePins ? data?.pins || [] : [];
  const fields = {
    context:[s.pageVersion,s.currentStep,s.liveViewBookId,s.liveViewPage,visible,!!s.hidePins,!!data,null,showInk,showMasks],
    ink:ink.map(p=>[p.tool,p.color,p.ratio,p.points.map(pt=>[Math.round(pt.x*100),Math.round(pt.y*100)])]),
    pins:pins.map(({id,x,y,errors,note,createdAt,authorName,sessionId})=>({id,x,y,errors,note,createdAt,authorName,sessionId})),
    masks:showMasks ? [data?.wordMask || [],data?.blurRegions || []] : [[],[]]
  };
  return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,JSON.stringify(v)]));
}

const coord=n=>Number.isFinite(n)?Math.min(100,Math.max(0,n)):0;
const position=p=>({x:coord(p.x),y:coord(p.y)});
export function parseBoard(raw) {
  const [version,step,book,page,visible,hidden,hasData,revision,showInk=true,showMasks=true]=JSON.parse(raw.context);
  const [wordMask,regions]=JSON.parse(raw.masks);
  const strokes=JSON.parse(raw.ink).map(([tool,color,ratio,points])=>({
    tool,color:String(color),ratio:Number(ratio)||1,
    points:points.map(([x,y])=>({x:coord(x/100),y:coord(y/100)}))
  }));
  const pins=JSON.parse(raw.pins).map(p=>({...p,...position(p),audioDataUrl:null}));
  const blurRegions=regions.map(p=>({...p,...position(p),w:coord(p.w),h:coord(p.h)}));
  return {version,revision,step,book,page,visible,hidden,showInk,showMasks,data:hasData?{wordMask,blurRegions,pins,strokes}:null};
}
export function boardMatches(b,s) {
  return !!b && !!s && !(b.revision < s.boardRevision) && b.version===s.pageVersion && b.step===s.currentStep &&
    b.book===s.liveViewBookId && b.page===s.liveViewPage;
}

let preview;
export function sendPreview(sessionId,book,page,stroke) {
  preview?.(sessionId,book,page,stroke);
}
export function setPreviewSender(fn) { preview=fn; }
