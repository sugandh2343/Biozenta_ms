export function regionalRows<T extends {id:number;kind:string;data:any}>(rows:T[],regions:string[]):T[] {
  if(!regions.length)return rows;
  const allowed=new Set(regions);
  const deals=new Set(rows.filter(r=>r.kind==="deal"&&allowed.has(r.data.territory)).map(r=>Number(r.id)));
  return rows.filter(r=>{
    if(["contact","deal","business"].includes(r.kind))return allowed.has(r.data.territory);
    if(r.kind==="territory")return allowed.has(r.data.name);
    if(["event","followup"].includes(r.kind))return deals.has(Number(r.data.dealId));
    return false;
  });
}
export function regionalWrite(kind:string,data:any,regions:string[],dealTerritory?:string) {
  if(!regions.length)return true;
  if(["contact","deal","business"].includes(kind))return regions.includes(data.territory);
  if(kind==="territory")return regions.includes(data.name);
  if(["event","followup"].includes(kind))return !!data.dealId&&regions.includes(dealTerritory||"");
  return false;
}
