// Run: node scripts/test-mail-bulk.mjs (after npm ci).
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
const directory=await mkdtemp(join(tmpdir(),"inbox-bulk-tests-"));
try {
 for(const name of ["mail-bulk","mail-bulk-download","mail-identity","contact-store","contact-portability","definition-bulk","mailbox-list"]){
  const output=join(directory,`${name}.cjs`);
  await build({entryPoints:[`${name}.test.ts`],bundle:true,platform:"node",format:"cjs",alias:{"~":"./app"},outfile:output});
  const result=spawnSync(process.execPath,["--test",output],{stdio:"inherit"});
  if(result.status!==0){process.exitCode=result.status??1;break;}
 }
}finally{
 const expected=resolve(tmpdir())+sep+"inbox-bulk-tests-";
 if(!resolve(directory).startsWith(expected))throw new Error("Unexpected test output path");
 await rm(directory,{recursive:true,force:true});
}
