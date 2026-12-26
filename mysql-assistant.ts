export type InsightInput={contacts:number;campaigns:number;opportunities:number;pendingApprovals:number;pipelineValue:number};
export type Assistant=(data:InsightInput)=>Promise<string>;
// Only aggregate counts and values are passed to adapters.
export const testAssistant:Assistant=async d=>`Controlled test summary: ${d.contacts} contacts, ${d.campaigns} campaigns and ${d.opportunities} opportunities. ${d.pendingApprovals} campaigns await review.`;
export function httpAssistant(url:string,token:string,fetcher:typeof fetch=fetch):Assistant {
  if(new URL(url).protocol!=="https:"||token.length<32)throw Error("Invalid assistant configuration");
  return async data=>{
    const r=await fetcher(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({aggregate:data})});
    if(!r.ok)throw Error("Assistant unavailable");
    const b:any=await r.json();if(typeof b.text!=="string"||!b.text.trim()||b.text.length>4000)throw Error("Invalid assistant response");
    return b.text;
  };
}
export function demoAssistant():Assistant|undefined {
  return process.env.BMC_AI_TEST==="true"?testAssistant:undefined;
}
