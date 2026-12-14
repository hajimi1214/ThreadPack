import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import { generateProjectContext } from '../src/projects/memory-context';
import { serializeProjectTrustAudit, verifyProjectTrustAudit } from '../src/projects/memory-export';
import { publicKeyFingerprint, verifyTrustEventChain } from '../src/projects/trust-crypto';
import * as store from '../src/projects/store';

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

test('correcting a revoked confirmed fact preserves its signed history and requires fresh confirmation', async () => {
  const project = await store.createProject('Lifecycle integration');
  const { recoveryBundle } = await store.createProjectTrustIdentity(project.id, 'synthetic-stage-two-recovery-passphrase');
  await store.acknowledgeProjectRecoveryBundle(project.id, recoveryBundle.publicKeyFingerprint);

  const snapshot = (text: string) => `${JSON.stringify({ id: 'm-1', role: 'user', content: text })}\n`;
  const originalText = 'We decided to keep the local cache for seven days.';
  const correctedText = 'We decided to keep the local cache for three days.';
  const sessionInput = (content: string) => ({
    title: 'Decision source', sourceName: 'session.json', platform: 'generic' as const,
    sourceId: 'lifecycle-session', format: 'JSONL', messageCount: 1, content,
  });

  const firstSession = await store.saveProjectSession(project.id, sessionInput(snapshot(originalText)));
  const draft = await store.createProjectMemoryFact(project.id, {
    category: 'decision', topic: 'Cache retention', statement: 'Keep the local cache for seven days.',
    origin: 'user', status: 'needs-review', evidence: [{ kind: 'conversation', reference: 'message m-1',
      quote: originalText, sessionId: firstSession.sessionId, version: firstSession.version, messageId: 'm-1' }],
  });
  const confirmed = await store.updateProjectMemoryStatus(project.id, draft.id, 'confirmed');
  assert.equal(confirmed.confirmationTrust, 'authenticated');

  const secondSession = await store.saveProjectSession(project.id, sessionInput(snapshot(correctedText)));
  assert.equal(secondSession.sessionId, firstSession.sessionId);
  assert.equal(secondSession.version, 2);
  const staleFacts = await store.listProjectMemory(project.id);
  const staleSessionStates = await store.listProjectSessionStates(project.id);
  const staleContext = generateProjectContext({ project, projectId: project.id, facts: staleFacts,
    sessions: staleSessionStates, sessionStatesComplete: true, query: '', budget: 10_000 });
  assert.ok(!staleContext.text.includes('Keep the local cache for seven days.'));
  assert.ok(staleContext.omissions.some(omission => omission.id === draft.id && omission.reason === 'stale-evidence'));
  await assert.rejects(store.updateProjectMemoryStatus(project.id, draft.id, 'confirmed'));

  const review = await store.updateProjectMemoryStatus(project.id, draft.id, 'needs-review');
  assert.equal(review.confirmationTrust, 'revoked');
  assert.ok(review.confirmationRevocationEventId);
  const corrected = await store.createProjectMemoryFact(project.id, {
    category: 'decision', topic: 'Cache retention', statement: 'Keep the local cache for three days.',
    origin: 'user', status: 'needs-review', evidence: [{ kind: 'conversation', reference: 'message m-1',
      quote: correctedText, sessionId: firstSession.sessionId, version: 2, messageId: 'm-1' }],
    updateReviewSource: { factId: review.id, expectedRevision: review.revision!, expectedUpdatedAt: review.updatedAt },
  });
  assert.equal(corrected.id, review.id);
  assert.equal(corrected.status, 'needs-review');
  assert.equal(corrected.confirmationEventId, confirmed.confirmationEventId);
  assert.equal(corrected.confirmationRevocationEventId, review.confirmationRevocationEventId);
  const reconfirmed = await store.updateProjectMemoryStatus(project.id, corrected.id, 'confirmed');
  assert.equal(reconfirmed.confirmationTrust, 'authenticated');
  assert.notEqual(reconfirmed.confirmationEventId, confirmed.confirmationEventId);
  assert.equal(reconfirmed.confirmationVersion, 2);
  assert.equal(reconfirmed.evidence[0]?.version, 2);

  const trust = await store.getProjectTrustSummary(project.id);
  assert.equal(trust.trusted, true);
  assert.equal(trust.readyForConfirmations, true);
  assert.deepEqual(trust.events.map(event => event.eventType), [
    'claim.confirmed', 'claim.confirmation-revoked', 'claim.confirmed',
  ]);
  assert.equal(trust.verification?.valid, true);

  await store.rotateProjectTrustKey(project.id);
  await store.revokeProjectTrustKey(project.id, trust.state!.rootKeyId);
  const rotatedTrust = await store.getProjectTrustSummary(project.id);
  const serializedAudit = serializeProjectTrustAudit(project.id, rotatedTrust);
  const audit = JSON.parse(serializedAudit);
  assert.ok(serializedAudit.endsWith('\n'));
  assert.equal(audit.format, 'threadpack_project_trust_audit');
  assert.equal(audit.events.length, 5);
  assert.deepEqual(audit.events, rotatedTrust.events);
  const verifiedAudit = await verifyTrustEventChain(audit.events, {
    [audit.publicIdentity.rootKeyId]: audit.publicIdentity.rootPublicKeyJwk,
    [audit.publicIdentity.recoveryKeyId]: audit.publicIdentity.recoveryPublicKeyJwk,
  });
  assert.equal(verifiedAudit.head.eventHash, audit.publicIdentity.headHash);
  assert.deepEqual(verifiedAudit.revokedKeyIds, [trust.state!.rootKeyId]);
  const auditVerification = await verifyProjectTrustAudit(serializedAudit,
    await publicKeyFingerprint(audit.publicIdentity.recoveryPublicKeyJwk));
  assert.equal(auditVerification.eventCount, 5);
  assert.equal(auditVerification.projectId, project.id);
  await assert.rejects(verifyProjectTrustAudit(serializedAudit, '0'.repeat(64)), /fingerprint does not match/);
  const changedAudit = structuredClone(audit);
  changedAudit.events[0].subjectId = 'changed-after-signing';
  await assert.rejects(verifyProjectTrustAudit(JSON.stringify(changedAudit),
    await publicKeyFingerprint(audit.publicIdentity.recoveryPublicKeyJwk)));
  assert.deepEqual(Object.keys(audit.publicIdentity).sort(), [
    'activeKeyId', 'headHash', 'recoveryKeyId', 'recoveryPublicKeyJwk', 'rootKeyId', 'rootPublicKeyJwk', 'sequence',
  ]);
  assert.ok(!serializedAudit.includes(recoveryBundle.ciphertext));
  assert.ok(!serializedAudit.includes('recoveryBundle'));
  assert.ok(!serializedAudit.includes('privateKey'));
  assert.throws(() => serializeProjectTrustAudit('another-project', rotatedTrust), /does not belong/);
  assert.throws(() => serializeProjectTrustAudit(project.id, { ...rotatedTrust, verification: undefined }), /could not be verified/);
  const crossProject = structuredClone(rotatedTrust);
  crossProject.events[0]!.projectId = 'another-project';
  assert.throws(() => serializeProjectTrustAudit(project.id, crossProject), /another project/);
  const privateKey = structuredClone(rotatedTrust);
  privateKey.state!.rootPublicKeyJwk.d = 'synthetic-private-value';
  assert.throws(() => serializeProjectTrustAudit(project.id, privateKey), /only public signing keys/);
  const extraMetadata = structuredClone(rotatedTrust);
  extraMetadata.events[0]!.details!.recoveryBundle = recoveryBundle;
  assert.throws(() => serializeProjectTrustAudit(project.id, extraMetadata), /unsupported signed event metadata/);

  const secondReview = await store.updateProjectMemoryStatus(project.id, draft.id, 'needs-review');
  const directlyConfirmed = await store.createProjectMemoryFact(project.id, {
    category: 'decision', topic: 'Cache retention', statement: corrected.statement, origin: 'user', status: 'confirmed',
    evidence: [], updateReviewSource: { factId: secondReview.id, expectedRevision: secondReview.revision!,
      expectedUpdatedAt: secondReview.updatedAt },
    evidenceSource: { factId: secondReview.id, expectedRevision: secondReview.revision!,
      expectedUpdatedAt: secondReview.updatedAt, retainedEvidenceIds: secondReview.evidence.map(evidence => evidence.id) },
  });
  assert.equal(directlyConfirmed.id, draft.id);
  assert.equal(directlyConfirmed.confirmationTrust, 'authenticated');
  assert.equal(directlyConfirmed.confirmationVersion, 3);
  assert.equal(directlyConfirmed.supersedes, undefined);
  assert.equal((await store.listProjectMemory(project.id)).length, 1);
  const finalTrust = await store.getProjectTrustSummary(project.id);
  assert.deepEqual(finalTrust.events.slice(0, 5), rotatedTrust.events);
  assert.deepEqual(finalTrust.events.slice(5).map(event => event.eventType), ['claim.confirmation-revoked', 'claim.confirmed']);
  assert.equal(finalTrust.verification?.valid, true);
});

test('conversation evidence cannot cross project boundaries during memory creation', async () => {
  const sourceProject = await store.createProject('Evidence owner');
  const targetProject = await store.createProject('Separate memory scope');
  const text = 'This source belongs only to its owning project.';
  const session = await store.saveProjectSession(sourceProject.id, {
    title: 'Private project source', sourceName: 'source.json', platform: 'generic',
    sourceId: 'isolated-evidence-session', format: 'JSONL', messageCount: 1,
    content: `${JSON.stringify({ id: 'private-message', role: 'user', content: text })}\n`,
  });

  await assert.rejects(store.createProjectMemoryFact(targetProject.id, {
    category: 'decision', topic: 'Cross-project attempt', statement: text, origin: 'user', status: 'needs-review',
    evidence: [{ kind: 'conversation', reference: 'borrowed source', quote: text,
      sessionId: session.sessionId, version: session.version, messageId: 'private-message' }],
  }), /unavailable in that saved version/);
  assert.deepEqual(await store.listProjectMemory(targetProject.id), []);
  assert.equal((await store.listProjectSessions(sourceProject.id)).total, 1);
});

test('restoring a signed confirmation backup does not trust the imported identity on a new local project', async () => {
  const source = await store.createProject('Backup trust source');
  const { recoveryBundle } = await store.createProjectTrustIdentity(source.id, 'synthetic-stage-two-backup-passphrase');
  await store.acknowledgeProjectRecoveryBundle(source.id, recoveryBundle.publicKeyFingerprint);
  const text = 'A signed decision survives backup as history, not as local authority.';
  const session = await store.saveProjectSession(source.id, {
    title: 'Decision source', sourceName: 'source.json', platform: 'generic', sourceId: 'backup-session',
    format: 'JSONL', messageCount: 1, content: `${JSON.stringify({ id: 'm-1', role: 'user', content: text })}\n`,
  });
  const draft = await store.createProjectMemoryFact(source.id, {
    category: 'decision', topic: 'Backup authority', statement: text, origin: 'user', status: 'needs-review',
    evidence: [{ kind: 'conversation', reference: 'source message', quote: text,
      sessionId: session.sessionId, version: session.version, messageId: 'm-1' }],
  });
  await store.updateProjectMemoryStatus(source.id, draft.id, 'confirmed');
  const backup = await store.exportProjectBackup(source.id);
  const { sourceChainHash } = await store.preflightProjectBackup(backup);
  const restored = await store.restoreProjectBackup(backup, undefined, sourceChainHash);
  assert.notEqual(restored.project.id, source.id);

  const imported = (await store.listProjectMemory(restored.project.id)).find(fact => fact.id === draft.id);
  assert.equal(imported?.status, 'confirmed');
  assert.equal(imported?.confirmationTrust, 'legacy-unverified');
  const restoredTrust = await store.getProjectTrustSummary(restored.project.id);
  assert.equal(restoredTrust.trusted, false);
  assert.equal(restoredTrust.readyForConfirmations, false);
});

test('trusted expiry removes a confirmed fact from current memory and signs the terminal transition', async () => {
  const project = await store.createProject('Expiring memory');
  const { recoveryBundle } = await store.createProjectTrustIdentity(project.id, 'synthetic-stage-two-expiry-passphrase');
  await store.acknowledgeProjectRecoveryBundle(project.id, recoveryBundle.publicKeyFingerprint);
  const expiresAt = Date.now() + 60_000;
  const draft = await store.createProjectMemoryFact(project.id, {
    category: 'preference', topic: 'Temporary preference', statement: 'Use temporary cache settings.',
    origin: 'user', status: 'needs-review', evidence: [], expiresAt,
  });
  const confirmed = await store.updateProjectMemoryStatus(project.id, draft.id, 'confirmed');
  assert.equal(confirmed.confirmationTrust, 'authenticated');

  const actualNow = Date.now;
  Date.now = () => actualNow() + 120_000;
  try {
    const [expired] = await store.listProjectMemory(project.id);
    assert.equal(expired?.id, draft.id);
    assert.equal(expired?.status, 'expired');
    assert.equal(expired?.expiredAt, expiresAt);
    assert.equal(expired?.lifecycleTrust, 'authenticated');
    assert.equal(expired?.confirmationTrust, 'revoked');
    const context = generateProjectContext({ project, projectId: project.id, facts: [expired!], sessions: [],
      sessionStatesComplete: true, query: '', budget: 10_000 });
    assert.ok(!context.text.includes('Use temporary cache settings.'));
    assert.ok(context.omissions.some(omission => omission.id === draft.id && omission.reason === 'terminal-status'));
    const reviewDraft = await store.createProjectMemoryFact(project.id, {
      category: 'preference', topic: 'Temporary preference', statement: 'Use temporary cache settings.',
      origin: 'user', status: 'needs-review', evidence: [], reconsiders: expired!.id,
    });
    assert.equal(reviewDraft.status, 'needs-review');
    assert.equal(reviewDraft.reconsiders, expired!.id);
    const stillExpired = (await store.listProjectMemory(project.id)).find(fact => fact.id === draft.id);
    assert.equal(stillExpired?.status, 'expired');
    const reconfirmed = await store.updateProjectMemoryStatus(project.id, reviewDraft.id, 'confirmed');
    assert.equal(reconfirmed.confirmationTrust, 'authenticated');
    const currentFacts = await store.listProjectMemory(project.id);
    assert.equal(currentFacts.find(fact => fact.id === draft.id)?.status, 'expired');
    assert.equal(currentFacts.find(fact => fact.id === reviewDraft.id)?.status, 'confirmed');
    const trust = await store.getProjectTrustSummary(project.id);
    assert.deepEqual(trust.events.map(event => event.eventType), [
      'claim.confirmed', 'claim.confirmation-revoked', 'claim.confirmed',
    ]);
    assert.equal(trust.events[1]?.details?.reason, 'expired');
    assert.equal(trust.events[1]?.details?.toStatus, 'expired');
    assert.equal(trust.verification?.valid, true);
  } finally { Date.now = actualNow; }
});

test('revoking confirmation also revokes linked accepted updates when a fact needs review', async () => {
  const project = await store.createProject('Review update revocation lifecycle');
  const { recoveryBundle } = await store.createProjectTrustIdentity(project.id, 'synthetic-stage-two-review-revocation-passphrase');
  await store.acknowledgeProjectRecoveryBundle(project.id, recoveryBundle.publicKeyFingerprint);
  const statusEvidence = 'This fact was sent back for review.';
  const relationEvidence = 'This evidence relationship is no longer current.';
  const content = [
    JSON.stringify({ id: 'message-status-review', role: 'user', content: statusEvidence }),
    JSON.stringify({ id: 'message-evidence-review', role: 'user', content: relationEvidence }),
  ].join('\n') + '\n';
  const session = await store.saveProjectSession(project.id, { title: 'Review source', sourceName: 'review.jsonl',
    platform: 'generic', format: 'JSONL', messageCount: 2, content });
  const factInputs = [
    { topic: 'Status review', statement: statusEvidence, messageId: 'message-status-review' },
    { topic: 'Evidence review', statement: relationEvidence, messageId: 'message-evidence-review' },
  ];
  const facts: Awaited<ReturnType<typeof store.createProjectMemoryFact>>[] = [];
  for (const input of factInputs) {
    const fact = await store.createProjectMemoryFact(project.id, {
      category: 'decision', topic: input.topic, statement: input.statement, origin: 'user', status: 'needs-review',
      evidence: [{ kind: 'conversation', reference: input.messageId, quote: input.statement,
        sessionId: session.sessionId, version: session.version, messageId: input.messageId }],
    });
    await store.updateProjectMemoryEvidenceRelation(project.id, fact.id, fact.evidence[0]!.id, 'supports');
    facts.push(await store.updateProjectMemoryStatus(project.id, fact.id, 'confirmed'));
  }

  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('threadpack-project-library');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const changedAt = Date.now();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('updates', 'readwrite');
    for (const [index, fact] of facts.entries()) {
      const proposalId = `synthetic-review-update-${index}`;
      transaction.objectStore('updates').put({
        key: `${project.id}\0${proposalId}`, id: proposalId, projectId: project.id, client: 'synthetic-client',
        idempotencyKey: `synthetic-review-idempotency-${index}`, category: 'decision', topic: fact.topic,
        statement: fact.statement, evidenceReference: 'synthetic evidence', evidenceQuote: fact.statement,
        sessionId: session.sessionId, sessionVersion: session.version, messageId: fact.evidence[0]!.messageId,
        createdAt: changedAt, status: 'accepted', acceptedFactId: fact.id, reviewedAt: changedAt,
        statusHistory: [{ status: 'pending', changedAt: changedAt - 2 }, { status: 'reviewing', changedAt: changedAt - 1 },
          { status: 'accepted', changedAt }],
        auditHistory: [{ action: 'submitted', actor: 'mcp-client', changedAt: changedAt - 2 },
          { action: 'review-started', actor: 'user', changedAt: changedAt - 1 },
          { action: 'accepted', actor: 'user', changedAt }],
      });
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  db.close();

  const statusReview = await store.updateProjectMemoryStatus(project.id, facts[0]!.id, 'needs-review');
  assert.equal(statusReview.confirmationTrust, 'revoked');
  assert.ok(statusReview.confirmationRevocationEventId);
  let proposals = await store.listProjectUpdateProposals(project.id);
  const statusProposal = proposals.find(proposal => proposal.acceptedFactId === facts[0]!.id);
  assert.equal(statusProposal?.status, 'revoked');
  assert.equal(statusProposal?.statusHistory.at(-1)?.status, 'revoked');
  assert.equal(statusProposal?.auditHistory.at(-1)?.action, 'revoked');
  assert.equal(proposals.find(proposal => proposal.acceptedFactId === facts[1]!.id)?.status, 'accepted');

  await store.updateProjectMemoryEvidenceRelation(project.id, facts[1]!.id, facts[1]!.evidence[0]!.id, 'unverified');
  proposals = await store.listProjectUpdateProposals(project.id);
  const evidenceProposal = proposals.find(proposal => proposal.acceptedFactId === facts[1]!.id);
  assert.equal(evidenceProposal?.status, 'revoked');
  assert.equal(evidenceProposal?.statusHistory.at(-1)?.status, 'revoked');
  assert.equal(evidenceProposal?.auditHistory.at(-1)?.action, 'revoked');
});

test('expiring an accepted fact also revokes its linked update history', async () => {
  const project = await store.createProject('Expiring accepted update');
  const { recoveryBundle } = await store.createProjectTrustIdentity(project.id, 'synthetic-stage-two-linked-update-passphrase');
  await store.acknowledgeProjectRecoveryBundle(project.id, recoveryBundle.publicKeyFingerprint);
  const expiresAt = Date.now() + 60_000;
  const fact = await store.createProjectMemoryFact(project.id, {
    category: 'decision', topic: 'Temporary rollout', statement: 'Deploy during the approved window.',
    origin: 'user', status: 'needs-review', evidence: [], expiresAt,
  });
  await store.updateProjectMemoryStatus(project.id, fact.id, 'confirmed');

  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('threadpack-project-library');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const proposalId = 'synthetic-accepted-update';
  const changedAt = Date.now();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('updates', 'readwrite');
    transaction.objectStore('updates').put({
      key: `${project.id}\0${proposalId}`, id: proposalId, projectId: project.id, client: 'synthetic-client',
      idempotencyKey: 'synthetic-idempotency', category: 'decision', topic: fact.topic, statement: fact.statement,
      evidenceReference: 'synthetic evidence', evidenceQuote: fact.statement, sessionId: 'synthetic-session',
      sessionVersion: 1, messageId: 'synthetic-message', createdAt: changedAt, status: 'accepted',
      acceptedFactId: fact.id, reviewedAt: changedAt,
      statusHistory: [{ status: 'pending', changedAt: changedAt - 2 }, { status: 'reviewing', changedAt: changedAt - 1 },
        { status: 'accepted', changedAt }],
      auditHistory: [{ action: 'submitted', actor: 'mcp-client', changedAt: changedAt - 2 },
        { action: 'review-started', actor: 'user', changedAt: changedAt - 1 },
        { action: 'accepted', actor: 'user', changedAt }],
    });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  db.close();

  const actualNow = Date.now;
  Date.now = () => actualNow() + 120_000;
  try {
    const [revoked] = await store.listProjectUpdateProposals(project.id);
    assert.equal(revoked?.status, 'revoked');
    assert.equal(revoked?.acceptedFactId, fact.id);
    assert.equal(revoked?.statusHistory.at(-1)?.status, 'revoked');
    assert.equal(revoked?.auditHistory.at(-1)?.action, 'revoked');
    const [expired] = await store.listProjectMemory(project.id);
    assert.equal(expired?.status, 'expired');
  } finally { Date.now = actualNow; }
});

test('a rejected claim cannot re-enter under a new ID without explicit reconsideration', async () => {
  const project = await store.createProject('Rejected claim lifecycle');
  const { recoveryBundle } = await store.createProjectTrustIdentity(project.id, 'synthetic-stage-two-rejection-passphrase');
  await store.acknowledgeProjectRecoveryBundle(project.id, recoveryBundle.publicKeyFingerprint);
  const claim = { category: 'constraint' as const, topic: 'Data retention', statement: 'Retain project data for 30 days.',
    origin: 'user' as const, evidence: [] };
  const first = await store.createProjectMemoryFact(project.id, { ...claim, status: 'needs-review' });
  const confirmed = await store.updateProjectMemoryStatus(project.id, first.id, 'confirmed');
  assert.equal(confirmed.confirmationTrust, 'authenticated');
  const rejected = await store.updateProjectMemoryStatus(project.id, first.id, 'rejected');
  assert.equal(rejected.status, 'rejected');
  const [projectedRejected] = await store.listProjectMemory(project.id);
  assert.equal(projectedRejected?.lifecycleTrust, 'authenticated');

  await assert.rejects(store.createProjectMemoryFact(project.id, { ...claim, status: 'needs-review' }),
    /reconsider/i);
  assert.deepEqual((await store.listProjectMemory(project.id)).map(fact => fact.id), [first.id]);

  const reconsidered = await store.createProjectMemoryFact(project.id, {
    ...claim, status: 'needs-review', reconsiders: first.id,
  });
  assert.notEqual(reconsidered.id, first.id);
  assert.equal(reconsidered.status, 'needs-review');
  assert.equal(reconsidered.reconsiders, first.id);
  assert.deepEqual((await store.listProjectMemory(project.id)).map(fact => fact.id).sort(), [first.id, reconsidered.id].sort());
  const reconfirmed = await store.updateProjectMemoryStatus(project.id, reconsidered.id, 'confirmed');
  assert.equal(reconfirmed.confirmationTrust, 'authenticated');
  const trust = await store.getProjectTrustSummary(project.id);
  assert.deepEqual(trust.events.map(event => event.eventType), [
    'claim.confirmed', 'claim.confirmation-revoked', 'claim.confirmed',
  ]);
  assert.equal(trust.events[1]?.details?.reason, 'rejected');
  assert.equal(trust.events[1]?.details?.toStatus, 'rejected');
  assert.equal(trust.verification?.valid, true);
});
