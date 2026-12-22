import { start } from "./server";
const port=Number(process.env.PORT||3100);
if(!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid PORT");
start(undefined,port).then(() => console.log("Listening on loopback port "+port));
