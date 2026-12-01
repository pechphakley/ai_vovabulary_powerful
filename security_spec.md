# VocabMaster AI — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every user document and subcollection (`lessons`, `vocabulary`, `typingSessions`, `writingSubmissions`, `mistakes`, `studyActivity`) under `/users/{userId}` can ONLY be read or written by the authenticated, email-verified user whose `request.auth.uid == userId` AND whose document `ownerId == request.auth.uid`.
2. **No Shadow Fields**: Every create checks `keys().hasAll(...) && keys().hasOnly(...)`; every update checks `incoming().diff(existing()).affectedKeys().hasOnly(...)` inside an action-based rule wrapped by `isValid[Entity](incoming())`.
3. **Immutable Ownership & Timestamps**: `ownerId`, `id`, and `serverCreatedAt` cannot be modified after creation. `serverCreatedAt == request.time` on create; `serverUpdatedAt == request.time` on update.
4. **Terminal Session Locking**: Completed `typingSessions` (`existing().status == 'completed'`) cannot be mutated back to `active` or overwritten.
5. **Bounded Strings & Lists**: Every string field has an explicit `.size()` bound; every array field has a strict maximum `.size()` bound and checks element type when non-empty.
6. **Path ID Hardening**: All single-document path IDs (`userId`, `lessonId`, `vocabId`, `sessionId`, `submissionId`, `mistakeId`, `activityId`) match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/uid1/vocabulary/v1`.
2. **Cross-tenant get**: User `uid2` attempts to read `/users/uid1/vocabulary/v1`.
3. **Cross-tenant list**: User `uid2` queries `/users/uid1/lessons`.
4. **Unverified email write**: Authenticated user with `email_verified: false` creates a lesson.
5. **Owner spoofing**: User `uid1` creates `/users/uid1/lessons/l1` with `ownerId: "uid2"`.
6. **Shadow field injection**: User `uid1` updates profile with `{ isAdmin: true }`.
7. **ID poisoning**: Creating `/users/uid1/vocabulary/../../../bad` or a 200-char document ID.
8. **Oversized string DoW**: Creating a vocabulary word with a 50KB `simpleEnglishDefinition`.
9. **Unbounded array injection**: Creating a vocabulary item with 500 `exampleSentences`.
10. **Timestamp forgery**: Creating a lesson with client-forged `serverCreatedAt` instead of `request.time`.
11. **Terminal state unlock**: Updating a `typingSessions` doc where `existing().status == 'completed'` back to `'active'`.
12. **Immutable owner mutation**: Updating an existing vocabulary doc to change `ownerId` or `serverCreatedAt`.
