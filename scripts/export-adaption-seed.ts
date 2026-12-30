import { adaptionSeed } from "../tests/bench/adaptionSeed";

for (const example of adaptionSeed()) console.log(JSON.stringify(example));
