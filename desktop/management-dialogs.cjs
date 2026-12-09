const COPY = Object.freeze({
  en: {
    cancel: 'Cancel', close: 'Close', select: 'Select MCP client registry', jsonFiles: 'JSON files', issue: 'Issue access', rotate: 'Rotate token',
    update: 'Update permissions', revoke: 'Revoke access', tokenTitle: 'One-time MCP client token',
    issuedToken: 'Issued token for {client}', rotatedToken: 'Rotated token for {client}',
    issueTitle: 'Issue MCP client access?', issueMessage: 'Issue access for {client}?', issueDetail: 'The client will receive these grants:',
    rotateTitle: 'Rotate MCP client token?', rotateMessage: 'Replace the token for {client}?',
    rotateDetail: 'The existing token becomes invalid immediately. Existing grants are preserved:',
    permissionsTitle: 'Update MCP client permissions?', permissionsMessage: 'Change ThreadPack grants for {client}?',
    permissionsDetail: 'The existing token remains unchanged. The client will have these grants:',
    revokeTitle: 'Revoke MCP client access?', revokeMessage: 'Revoke access for {client}?',
    revokeDetail: 'This immediately revokes the credential’s ThreadPack registry access. It does not stop the client process or erase a token stored locally by the client. To restore ThreadPack access, issue a new credential and update the client configuration.',
    read: 'Read project data', updates: 'Create candidate updates', tasks: 'Coordinate tasks',
  },
  zh: {
    cancel: '取消', close: '关闭', select: '选择 MCP 客户端注册表', jsonFiles: 'JSON 文件', issue: '签发访问凭据', rotate: '轮换令牌',
    update: '更新权限', revoke: '撤销访问权限', tokenTitle: '一次性 MCP 客户端令牌',
    issuedToken: '已为 {client} 签发令牌', rotatedToken: '已为 {client} 轮换令牌',
    issueTitle: '签发 MCP 客户端访问权限？', issueMessage: '为 {client} 签发访问权限？', issueDetail: '客户端将获得以下权限：',
    rotateTitle: '轮换 MCP 客户端令牌？', rotateMessage: '替换 {client} 的令牌？',
    rotateDetail: '旧令牌会立即失效。现有权限保持不变：',
    permissionsTitle: '更新 MCP 客户端权限？', permissionsMessage: '更改 {client} 的 ThreadPack 权限？',
    permissionsDetail: '现有令牌保持不变。客户端将获得以下权限：',
    revokeTitle: '撤销 MCP 客户端访问权限？', revokeMessage: '撤销 {client} 的访问权限？',
    revokeDetail: '这会立即撤销此凭据访问 ThreadPack 注册表的权限，但不会停止客户端进程，也不会删除客户端本地保存的令牌。如需恢复 ThreadPack 访问，请签发新凭据并更新客户端配置。',
    read: '读取项目数据', updates: '提交候选更新', tasks: '协调任务',
  },
  ja: {
    cancel: 'キャンセル', close: '閉じる', select: 'MCP クライアントレジストリを選択', jsonFiles: 'JSON ファイル', issue: 'アクセスを発行', rotate: 'トークンを更新',
    update: '権限を更新', revoke: 'アクセスを取り消す', tokenTitle: '一度だけ表示される MCP クライアントトークン',
    issuedToken: '{client} のトークンを発行しました', rotatedToken: '{client} のトークンを更新しました',
    issueTitle: 'MCP クライアントのアクセスを発行しますか？', issueMessage: '{client} にアクセスを発行しますか？', issueDetail: 'クライアントに次の権限を付与します：',
    rotateTitle: 'MCP クライアントのトークンを更新しますか？', rotateMessage: '{client} のトークンを置き換えますか？',
    rotateDetail: '現在のトークンは直ちに無効になります。既存の権限は維持されます：',
    permissionsTitle: 'MCP クライアントの権限を更新しますか？', permissionsMessage: '{client} の ThreadPack 権限を変更しますか？',
    permissionsDetail: '現在のトークンは変更されません。クライアントには次の権限が設定されます：',
    revokeTitle: 'MCP クライアントのアクセスを取り消しますか？', revokeMessage: '{client} のアクセスを取り消しますか？',
    revokeDetail: 'この操作は ThreadPack レジストリへのアクセスを直ちに取り消します。クライアントプロセスの停止や、クライアントに保存されたトークンの削除は行いません。アクセスを戻すには、新しい認証情報を発行してクライアント設定を更新してください。',
    read: 'プロジェクトデータの読み取り', updates: '更新候補の作成', tasks: 'タスクの調整',
  },
  fr: {
    cancel: 'Annuler', close: 'Fermer', select: 'Sélectionner le registre des clients MCP', jsonFiles: 'Fichiers JSON', issue: 'Autoriser l’accès', rotate: 'Renouveler le jeton',
    update: 'Modifier les autorisations', revoke: 'Révoquer l’accès', tokenTitle: 'Jeton client MCP à usage unique',
    issuedToken: 'Jeton émis pour {client}', rotatedToken: 'Jeton renouvelé pour {client}',
    issueTitle: 'Autoriser l’accès du client MCP ?', issueMessage: 'Autoriser l’accès de {client} ?', issueDetail: 'Le client recevra ces autorisations :',
    rotateTitle: 'Renouveler le jeton du client MCP ?', rotateMessage: 'Remplacer le jeton de {client} ?',
    rotateDetail: 'Le jeton actuel sera immédiatement invalidé. Les autorisations existantes seront conservées :',
    permissionsTitle: 'Modifier les autorisations du client MCP ?', permissionsMessage: 'Modifier les droits ThreadPack de {client} ?',
    permissionsDetail: 'Le jeton actuel restera inchangé. Le client disposera de ces autorisations :',
    revokeTitle: 'Révoquer l’accès du client MCP ?', revokeMessage: 'Révoquer l’accès de {client} ?',
    revokeDetail: 'Cette action révoque immédiatement l’accès de cet identifiant au registre ThreadPack. Elle n’arrête pas le processus client et ne supprime pas le jeton enregistré localement par le client. Pour rétablir l’accès, émettez un nouvel identifiant et mettez à jour la configuration du client.',
    read: 'Lire les données du projet', updates: 'Créer des mises à jour candidates', tasks: 'Coordonner les tâches',
  },
  es: {
    cancel: 'Cancelar', close: 'Cerrar', select: 'Seleccionar el registro de clientes MCP', jsonFiles: 'Archivos JSON', issue: 'Conceder acceso', rotate: 'Rotar token',
    update: 'Actualizar permisos', revoke: 'Revocar acceso', tokenTitle: 'Token de cliente MCP de un solo uso',
    issuedToken: 'Token emitido para {client}', rotatedToken: 'Token rotado para {client}',
    issueTitle: '¿Conceder acceso al cliente MCP?', issueMessage: '¿Conceder acceso a {client}?', issueDetail: 'El cliente recibirá estos permisos:',
    rotateTitle: '¿Rotar el token del cliente MCP?', rotateMessage: '¿Reemplazar el token de {client}?',
    rotateDetail: 'El token actual se invalidará de inmediato. Se conservarán los permisos existentes:',
    permissionsTitle: '¿Actualizar los permisos del cliente MCP?', permissionsMessage: '¿Cambiar los permisos de ThreadPack para {client}?',
    permissionsDetail: 'El token actual no cambiará. El cliente tendrá estos permisos:',
    revokeTitle: '¿Revocar el acceso del cliente MCP?', revokeMessage: '¿Revocar el acceso de {client}?',
    revokeDetail: 'Esto revoca de inmediato el acceso de esta credencial al registro de ThreadPack. No detiene el proceso cliente ni elimina el token que el cliente guarde localmente. Para recuperar el acceso, emite una credencial nueva y actualiza la configuración del cliente.',
    read: 'Leer datos del proyecto', updates: 'Crear actualizaciones candidatas', tasks: 'Coordinar tareas',
  },
});

function format(text, client) { return text.replaceAll('{client}', client); }

function getManagementDialogCopy(locale, operation, maskedId, permissions = {}) {
  const copy = COPY[locale] ?? COPY.en;
  if (operation === 'select') return { title: copy.select, filterName: copy.jsonFiles };
  if (operation === 'token') return {
    title: copy.tokenTitle,
    message: format(permissions.operation === 'issue' ? copy.issuedToken : copy.rotatedToken, maskedId),
    detail: permissions.token,
    buttons: [copy.close],
  };
  if (operation === 'revoke') return {
    title: copy.revokeTitle, message: format(copy.revokeMessage, maskedId), detail: copy.revokeDetail,
    buttons: [copy.cancel, copy.revoke],
  };
  const issue = operation === 'issue';
  const update = operation === 'permissions';
  const grants = [copy.read, ...(permissions.candidateUpdates ? [copy.updates] : []),
    ...(permissions.taskCoordination ? [copy.tasks] : [])].join('\n');
  return {
    title: issue ? copy.issueTitle : update ? copy.permissionsTitle : copy.rotateTitle,
    message: format(issue ? copy.issueMessage : update ? copy.permissionsMessage : copy.rotateMessage, maskedId),
    detail: `${issue ? copy.issueDetail : update ? copy.permissionsDetail : copy.rotateDetail}\n${grants}`,
    buttons: [copy.cancel, issue ? copy.issue : update ? copy.update : copy.rotate],
  };
}

module.exports = { getManagementDialogCopy };
