// Permisos RBAC de la plataforma (matriz de acceso, sección #7 del reporte).
// Es un subconjunto de la matriz de acceso del proyecto (Parte 2): al integrar el motor
// de autorización del equipo (Parte 4), estos permisos se fusionan con su matriz.
// Ningún rol tiene "auditoria:modificar" ni "auditoria:eliminar": la bitácora es de solo anexado.

export const ROLE_PERMISSIONS = {
  Administrador: [
    'usuarios:consultar', 'usuarios:crear', 'usuarios:modificar', 'usuarios:eliminar',
    'usuarios:activar', 'usuarios:asignar_rol', 'roles:consultar',
    'dispositivos:consultar', 'dispositivos:administrar',
    'red:consultar', 'red:simular', 'red:administrar',
    'auditoria:consultar', 'auditoria:exportar',
  ],
  // usuarios:consultar del Profesor queda acotado por ReBAC: solo los estudiantes de los grupos que imparte.
  // Sin acceso a políticas globales ni a la auditoría (sección #6).
  Profesor: ['usuarios:consultar', 'dispositivos:consultar'],
  // El Técnico consulta y simula las ACL para diagnosticar conectividad, pero no las modifica.
  Técnico: ['dispositivos:consultar', 'red:consultar', 'red:simular'],
  Estudiante: ['dispositivos:consultar'],
  // El Auditor tiene acceso de solo lectura a usuarios, roles, red y auditoría.
  Auditor: [
    'usuarios:consultar', 'roles:consultar',
    'dispositivos:consultar', 'red:consultar', 'red:simular',
    'auditoria:consultar', 'auditoria:exportar',
  ],
};

export const PERMISSION_LABELS = {
  'usuarios:consultar': 'Consultar usuarios',
  'usuarios:crear': 'Registrar usuarios',
  'usuarios:modificar': 'Modificar información de usuarios',
  'usuarios:eliminar': 'Dar de baja usuarios',
  'usuarios:activar': 'Activar o desactivar cuentas',
  'usuarios:asignar_rol': 'Asignar roles',
  'roles:consultar': 'Consultar los permisos de cualquier rol',
  'dispositivos:consultar': 'Consultar dispositivos',
  'dispositivos:administrar': 'Modificar permisos y estado de dispositivos',
  'red:consultar': 'Consultar segmentos y reglas ACL',
  'red:simular': 'Simular comunicaciones entre segmentos',
  'red:administrar': 'Modificar reglas ACL',
  'auditoria:consultar': 'Consultar la bitácora de auditoría',
  'auditoria:exportar': 'Exportar la bitácora',
};

/** Resultado estándar de una decisión. */
export const allow = (regla, motivo) => ({ decision: 'PERMITIDO', regla, motivo });
export const deny = (regla, motivo) => ({ decision: 'DENEGADO', regla, motivo });

/**
 * Comprobaciones comunes antes de cualquier operación protegida:
 * 1) hay sesión, 2) la cuenta está activa, 3) el rol tiene el permiso.
 * Si no hay regla que lo permita, se deniega (denegar por defecto).
 */
export function checkPermission(user, permiso) {
  if (!user) return deny('AUTH-01', 'No hay una sesión autenticada');
  if (user.estado !== 'activo') return deny('ABAC-CUENTA', `La cuenta ${user.id} está en estado "${user.estado}"`);
  const perms = ROLE_PERMISSIONS[user.rol];
  if (!perms) return deny('RBAC-00', `El rol "${user.rol}" no existe en la matriz de acceso`);
  if (!perms.includes(permiso)) return deny('RBAC-01', `El rol ${user.rol} no tiene el permiso "${permiso}"`);
  return allow('RBAC-01', `El rol ${user.rol} tiene el permiso "${permiso}"`);
}

export const identityOf = (user) => (user
  ? { id: user.id, nombre: user.nombre, rol: user.rol }
  : { id: 'anónimo', nombre: 'Sin sesión', rol: '—' });
