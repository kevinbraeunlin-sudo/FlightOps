// Display-only fallback: never mutate the owned or selected livery.
export function liveryPreviewCandidates(model,selected){
 const generic=model?.liveries?.find(l=>l.name==="Generic"&&l.airline==null&&l.image);
 const seen=new Set();
 return [selected,generic].filter(l=>l?.image&&!seen.has(l.image)&&seen.add(l.image));
}
