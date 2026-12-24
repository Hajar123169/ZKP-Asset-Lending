'use strict';
const { Contract } = require('fabric-contract-api');
const { createHash, X509Certificate } = require('node:crypto');

const ZERO_HASH = '0x' + '0'.repeat(64);
const digest = (value) => createHash('sha256').update(value, 'utf8').digest('hex');

class AssetLending extends Contract {
  constructor() { super('AssetLending'); }

  _identity(ctx) {
    // The peer authenticates this certificate and verifies the proposal signature.
    return ctx.clientIdentity.getMSPID() + '::' + ctx.clientIdentity.getID();
  }

  _key(ctx, type, ...parts) {
    return ctx.stub.createCompositeKey(type, parts.map((part) => digest(part)));
  }

  async _read(ctx, key) {
    const data = await ctx.stub.getState(key);
    return data.length ? JSON.parse(data.toString('utf8')) : null;
  }

  async _write(ctx, key, value) {
    await ctx.stub.putState(key, Buffer.from(JSON.stringify(value)));
  }

  async _onlyAdmin(ctx) {
    const administrator = await this._read(ctx, 'administrator');
    if (administrator !== this._identity(ctx)) throw new Error('Admin uniquement');
  }

  _student(student) {
    if (typeof student !== 'string' || !/^[A-Za-z0-9_.-]+MSP::x509::.+::.+$/s.test(student)) {
      throw new Error('Adresse invalide');
    }
  }

  _request(requestId) {
    if (typeof requestId !== 'string' || !/^[0-9]+$/.test(requestId)) {
      throw new Error('Identifiant de demande invalide');
    }
    const value = BigInt(requestId);
    if (value >= (1n << 256n)) throw new Error('Identifiant de demande invalide');
    return value.toString();
  }

  async _asset(ctx, assetId) {
    const key = this._key(ctx, 'asset', assetId);
    const asset = await this._read(ctx, key);
    if (!asset) throw new Error('Actif inconnu');
    return { key, asset };
  }

  _view(asset) {
    return { name: asset.name, available: asset.borrower === null, borrower: asset.borrower };
  }

  _event(ctx, name, payload) {
    ctx.stub.setEvent(name, Buffer.from(JSON.stringify(payload)));
  }

  async InitLedger(ctx) {
    if (await this._read(ctx, 'administrator')) throw new Error('Deja initialise');
    const cert = new X509Certificate(ctx.clientIdentity.getIDBytes());
    if (ctx.clientIdentity.getMSPID() !== 'Org1MSP' || !cert.subject.split('\n').includes('OU=admin')) {
      throw new Error('Admin uniquement');
    }
    const administrator = this._identity(ctx);
    await this._write(ctx, 'administrator', administrator);
    return JSON.stringify({ admin: administrator });
  }

  async getIdentity(ctx) {
    return JSON.stringify({ id: this._identity(ctx), mspId: ctx.clientIdentity.getMSPID() });
  }

  async admin(ctx) {
    return JSON.stringify(await this._read(ctx, 'administrator'));
  }

  async addAsset(ctx, assetId, name) {
    await this._onlyAdmin(ctx);
    if (!assetId.length || !name.length) throw new Error('Identifiant ou nom vide');
    const key = this._key(ctx, 'asset', assetId);
    if (await this._read(ctx, key)) throw new Error('Actif deja enregistre');
    const asset = { name, borrower: null };
    await this._write(ctx, key, asset);
    this._event(ctx, 'AssetAdded', { assetId, name });
    return JSON.stringify(this._view(asset));
  }

  async setAuthorization(ctx, student, authorization) {
    await this._onlyAdmin(ctx);
    this._student(student);
    if (!/^0x[0-9a-fA-F]{64}$/.test(authorization)) throw new Error('Empreinte invalide');
    authorization = authorization.toLowerCase();
    await this._write(ctx, this._key(ctx, 'authorization', student), authorization);
    const result = { student, authorized: authorization !== ZERO_HASH };
    this._event(ctx, 'AuthorizationChanged', result);
    return JSON.stringify(result);
  }

  async authorizationHash(ctx, student) {
    this._student(student);
    return JSON.stringify(await this._read(ctx, this._key(ctx, 'authorization', student)) || ZERO_HASH);
  }

  async usedRequests(ctx, student, requestId) {
    this._student(student);
    requestId = this._request(requestId);
    return JSON.stringify(await this._read(ctx, this._key(ctx, 'request', student, requestId)) === true);
  }

  async borrowAsset(ctx, assetId, demoCode, requestId) {
    const { key, asset } = await this._asset(ctx, assetId);
    if (asset.borrower !== null) throw new Error('Actif deja emprunte');
    const student = this._identity(ctx);
    requestId = this._request(requestId);
    const requestKey = this._key(ctx, 'request', student, requestId);
    if (await this._read(ctx, requestKey)) throw new Error('Demande deja utilisee');
    const expected = await this._read(ctx, this._key(ctx, 'authorization', student));
    if (!expected || expected === ZERO_HASH) throw new Error('Compte non autorise');
    if (!demoCode.length || '0x' + digest(demoCode) !== expected) throw new Error('Autorisation invalide');

    await this._write(ctx, requestKey, true);
    asset.borrower = student;
    await this._write(ctx, key, asset);
    this._event(ctx, 'AssetBorrowed', { assetId, borrower: student, requestId });
    return JSON.stringify(this._view(asset));
  }

  async returnAsset(ctx, assetId) {
    const { key, asset } = await this._asset(ctx, assetId);
    const borrower = this._identity(ctx);
    if (asset.borrower !== borrower) throw new Error('Retour reserve a l emprunteur');
    asset.borrower = null;
    await this._write(ctx, key, asset);
    this._event(ctx, 'AssetReturned', { assetId, borrower });
    return JSON.stringify(this._view(asset));
  }

  async getAsset(ctx, assetId) {
    const { asset } = await this._asset(ctx, assetId);
    return JSON.stringify(this._view(asset));
  }
}
module.exports = AssetLending;
