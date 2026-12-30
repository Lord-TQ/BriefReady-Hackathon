import { inspectCodebase } from "../src/understand/codebase";

const [, , root, ...request] = process.argv;
if (!root)
  throw new Error(
    "Pass the path of the local repository you are authorized to inspect.",
  );
console.log(
  JSON.stringify(await inspectCodebase(root, request.join(" ")), null, 2),
);
