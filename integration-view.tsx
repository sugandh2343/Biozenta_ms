import React,{useEffect,useState} from "react";
import {api} from "./ui";
export function IntegrationSettings(){
  const [rows,set]=useState<any[]>([]),[error,warn]=useState("");
  const load=()=>api("integration-status").then(set).catch(e=>warn(e.message));
  useEffect(()=>{load()},[]);
  return <main><small>ADMINISTRATION / CONNECTIONS</small><h1>Integration settings</h1>
    <p>Configuration presence is checked on the server. Provider acceptance requires a separate sandbox verification.</p>
    <button onClick={load}>Refresh configuration status</button><strong>{error}</strong>
    <article><table><thead><tr><th>Integration</th><th>Configuration</th><th>Verification</th></tr></thead>
      <tbody>{rows.map(x=><tr key={x.name}><td>{x.name}</td><td>{x.configured?"Settings present":"Not configured"}</td><td>External verification pending</td></tr>)}</tbody>
    </table></article>
    <p>Set credentials through the hosting environment. Secrets are never displayed here.</p>
  </main>
}
