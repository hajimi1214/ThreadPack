const COPY = Object.freeze({
  en: {
    select: 'Choose or create MCP client registry', json: 'JSON files', issue: 'Issue MCP client access?', rotate: 'Rotate MCP client token?',
    permissions: 'Update MCP client permissions?', revoke: 'Revoke MCP client access?', token: 'One-time MCP client token',
    cancel: 'Cancel', close: 'Close', allow: 'Confirm', rotateNow: 'Rotate token', update: 'Update permissions', revokeNow: 'Revoke access',
    grants: 'Granted access:', replace: 'The existing token will become invalid immediately. Grants are preserved:',
    noToken: 'The token is shown once. Store it in the client’s protected environment.',
    revokeWarning: 'This revokes ThreadPack registry access only. It does not stop the client or delete a locally stored token.',
    read: 'Read project data', updates: 'Submit candidate updates', tasks: 'Coordinate tasks', project: 'Project ID', registry: 'Registry file',
  },
  zh: {
    select: '选择或创建 MCP 客户端注册表', json: 'JSON 文件', issue: '签发 MCP 客户端访问凭据？', rotate: '轮换 MCP 客户端令牌？',
    permissions: '更新 MCP 客户端权限？', revoke: '撤销 MCP 客户端访问？', token: '一次性 MCP 客户端令牌',
    cancel: '取消', close: '关闭', allow: '确认签发', rotateNow: '轮换令牌', update: '更新权限', revokeNow: '撤销访问',
    grants: '将授予以下权限：', replace: '旧令牌会立即失效，现有权限保持不变：',
    noToken: '令牌仅显示一次。请将其保存在客户端受保护的环境中。',
    revokeWarning: '这只撤销 ThreadPack 注册表访问权限，不会停止客户端进程或删除本地令牌。',
    read: '读取项目数据', updates: '提交候选更新', tasks: '协调任务', project: '项目 ID', registry: '注册表文件',
  },
  ja: {
    select: 'MCP クライアントレジストリを選択または作成', json: 'JSON ファイル', issue: 'MCP クライアントのアクセスを発行しますか？',
    rotate: 'MCP クライアントのトークンを更新しますか？', permissions: 'MCP クライアントの権限を更新しますか？',
    revoke: 'MCP クライアントのアクセスを取り消しますか？', token: '一度だけ表示される MCP クライアントトークン',
    cancel: 'キャンセル', close: '閉じる', allow: '発行', rotateNow: 'トークン更新', update: '権限を更新', revokeNow: 'アクセスを取り消す',
    grants: '次の権限を付与します：', replace: '現在のトークンは直ちに無効になります。既存の権限は維持されます：',
    noToken: 'トークンは一度だけ表示されます。クライアントの保護された環境に保存してください。',
    revokeWarning: 'ThreadPack レジストリへのアクセスだけを取り消します。クライアント停止や保存済みトークンの削除は行いません。',
    read: 'プロジェクトデータの読み取り', updates: '更新候補の送信', tasks: 'タスクの調整', project: 'プロジェクト ID', registry: 'レジストリファイル',
  },
  fr: {
    select: 'Choisir ou créer le registre MCP', json: 'Fichiers JSON', issue: 'Autoriser ce client MCP ?', rotate: 'Renouveler le jeton MCP ?',
    permissions: 'Modifier les autorisations MCP ?', revoke: 'Révoquer l’accès MCP ?', token: 'Jeton client MCP à usage unique',
    cancel: 'Annuler', close: 'Fermer', allow: 'Autoriser', rotateNow: 'Renouveler', update: 'Modifier', revokeNow: 'Révoquer',
    grants: 'Autorisations accordées :', replace: 'Le jeton actuel sera invalidé immédiatement. Les autorisations restent inchangées :',
    noToken: 'Le jeton ne s’affiche qu’une fois. Conservez-le dans l’environnement protégé du client.',
    revokeWarning: 'Révoque uniquement l’accès au registre ThreadPack. N’arrête pas le client et ne supprime pas son jeton local.',
    read: 'Lire les données du projet', updates: 'Envoyer des mises à jour candidates', tasks: 'Coordonner les tâches', project: 'ID du projet', registry: 'Fichier du registre',
  },
  es: {
    select: 'Elegir o crear el registro de clientes MCP', json: 'Archivos JSON', issue: '¿Conceder acceso al cliente MCP?', rotate: '¿Rotar token MCP?',
    permissions: '¿Actualizar permisos MCP?', revoke: '¿Revocar acceso MCP?', token: 'Token de cliente MCP de un solo uso',
    cancel: 'Cancelar', close: 'Cerrar', allow: 'Conceder', rotateNow: 'Rotar token', update: 'Actualizar permisos', revokeNow: 'Revocar acceso',
    grants: 'Permisos concedidos:', replace: 'El token actual se invalidará de inmediato. Se conservarán los permisos:',
    noToken: 'El token se muestra una sola vez. Guárdalo en el entorno protegido del cliente.',
    revokeWarning: 'Esto revoca solo el acceso al registro de ThreadPack. No detiene el cliente ni borra su token local.',
    read: 'Leer datos del proyecto', updates: 'Enviar actualizaciones candidatas', tasks: 'Coordinar tareas', project: 'ID del proyecto', registry: 'Archivo del registro',
  },
});

function getManagementDialogCopy(locale, action, client, permissions = {}, context = {}) {
  const copy = COPY[locale] ?? COPY.en;
  if (action === 'select') return { title: copy.select, filterName: copy.json };
  const target = [
    typeof context.projectId === 'string' ? copy.project + ': ' + context.projectId : '',
    typeof context.registryName === 'string' ? copy.registry + ': ' + context.registryName : '',
  ].filter(Boolean).join('\n');
  if (action === 'token') return {
    title: copy.token,
    message: client,
    detail: [permissions.token + '\n\n' + copy.noToken, target].filter(Boolean).join('\n\n'),
    buttons: [copy.close],
  };
  if (action === 'revoke') return {
    title: copy.revoke,
    message: client,
    detail: [target, copy.revokeWarning].filter(Boolean).join('\n\n'),
    buttons: [copy.cancel, copy.revokeNow],
  };
  const grantText = [copy.read, ...(permissions.candidateUpdates ? [copy.updates] : []),
    ...(permissions.taskCoordination ? [copy.tasks] : [])].join('\n');
  const message = action === 'issue' ? copy.issue : action === 'rotate' ? copy.rotate : copy.permissions;
  const detail = action === 'rotate' ? copy.replace : copy.grants;
  const button = action === 'issue' ? copy.allow : action === 'rotate' ? copy.rotateNow : copy.update;
  return { title: message, message: client, detail: [target, detail + '\n' + grantText].filter(Boolean).join('\n\n'), buttons: [copy.cancel, button] };
}

module.exports = { getManagementDialogCopy };
