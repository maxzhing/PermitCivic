/** Registry of state ADU laws: one JSON file per state. src/lib/stateLaws.ts checks each one at build time. */
import arLaw from "./ar.json";
import azLaw from "./az.json";
import caLaw from "./ca.json";
import coLaw from "./co.json";
import hiLaw from "./hi.json";
import iaLaw from "./ia.json";
import idLaw from "./id.json";
import maLaw from "./ma.json";
import mdLaw from "./md.json";
import meLaw from "./me.json";
import mtLaw from "./mt.json";
import ncLaw from "./nc.json";
import nvLaw from "./nv.json";
import orLaw from "./or.json";
import riLaw from "./ri.json";
import utLaw from "./ut.json";
import vaLaw from "./va.json";
import vtLaw from "./vt.json";
import waLaw from "./wa.json";
import wvLaw from "./wv.json";

export const STATE_LAW_FILES: { file: string; data: unknown }[] = [
  { file: "ar.json", data: arLaw },
  { file: "az.json", data: azLaw },
  { file: "ca.json", data: caLaw },
  { file: "co.json", data: coLaw },
  { file: "hi.json", data: hiLaw },
  { file: "ia.json", data: iaLaw },
  { file: "id.json", data: idLaw },
  { file: "ma.json", data: maLaw },
  { file: "md.json", data: mdLaw },
  { file: "me.json", data: meLaw },
  { file: "mt.json", data: mtLaw },
  { file: "nc.json", data: ncLaw },
  { file: "nv.json", data: nvLaw },
  { file: "or.json", data: orLaw },
  { file: "ri.json", data: riLaw },
  { file: "ut.json", data: utLaw },
  { file: "va.json", data: vaLaw },
  { file: "vt.json", data: vtLaw },
  { file: "wa.json", data: waLaw },
  { file: "wv.json", data: wvLaw },
];
