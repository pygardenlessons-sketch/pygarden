// Записує id квестів і ділянок для сервера: npm run export-ids
// (Запускати після змін у src/data/chapters — тест course-ids.test.ts нагадає.)

import { writeFileSync } from "node:fs";
import { COURSE_IDS_FILE, courseIdsJson } from "../src/data/course-ids.ts";

writeFileSync(new URL(`../${COURSE_IDS_FILE}`, import.meta.url), courseIdsJson());
console.log(`Записано ${COURSE_IDS_FILE}`);
