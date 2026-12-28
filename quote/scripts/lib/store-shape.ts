import { COLLECTIONS } from "../../src/lib/cms/schema";
import type { StoreShape } from "../../src/lib/store/pg-migrate";

/** CMS 밖에서 `recordCollection()` 으로 읽는 이름 — 새로 생기면 여기에 더한다(`npm run test:store` 가 코드와 맞는지 본다) */
export const OTHER_RECORD_COLLECTIONS = ["inquiry-flows", "inquiry-passports", "member-links"];

/** 코드가 컬렉션을 읽는 모양: 건별로 읽는 이름과, 그 가운데 예전 통째 파일을 함께 읽는 이름 */
export function storeShape(): StoreShape {
  return {
    record: new Set([...COLLECTIONS.filter((c) => c.perRecord).map((c) => `cms-${c.id}`), ...OTHER_RECORD_COLLECTIONS]),
    legacyMerge: new Set(COLLECTIONS.filter((c) => c.perRecord && c.legacySingle).map((c) => `cms-${c.id}`)),
  };
}
