// Sesión SIMULADA. La identidad se elige de una lista de identidades de prueba (no hay contraseñas).
// En el despliegue, Session.login() se sustituye por la identidad que entrega Microsoft Entra ID
// (en Azure Static Web Apps, /.auth/me), validada de nuevo en el servidor (sección #11).
// Las identidades las administra el módulo de identidades (js/modules/identity.js, sección #9).

import { deny, allow } from './authz.js';

export class Session {
  constructor({ storage, audit, directory }) {
    this.storage = storage;
    this.audit = audit;
    this.directory = directory;
    this.currentId = storage.get('sesion', null);
  }

  get user() {
    const u = this.currentId ? this.directory.get(this.currentId) : null;
    return u && u.estado === 'activo' ? u : null;
  }

  login(userId) {
    const u = this.directory.get(userId);
    if (!u) {
      this.audit.record({ tipo: 'LOGIN', identidad: { id: String(userId), nombre: 'Desconocido', rol: '—' }, recurso: 'sesion', operacion: 'iniciar_sesion', resultado: 'DENEGADO', motivo: 'Identidad inexistente', regla: 'AUTH-02' });
      return deny('AUTH-02', 'Identidad inexistente');
    }
    if (u.estado !== 'activo') {
      this.audit.record({ tipo: 'LOGIN', user: u, recurso: 'sesion', operacion: 'iniciar_sesion', resultado: 'DENEGADO', motivo: `Cuenta en estado "${u.estado}"`, regla: 'ABAC-CUENTA' });
      return deny('ABAC-CUENTA', `La cuenta ${u.id} está en estado "${u.estado}"`);
    }
    if (this.user) this.logout();
    this.currentId = u.id;
    this.storage.set('sesion', u.id);
    this.audit.record({ tipo: 'LOGIN', user: u, recurso: 'sesion', operacion: 'iniciar_sesion', resultado: 'PERMITIDO', motivo: 'Identidad de prueba seleccionada', regla: 'AUTH-SIM' });
    return allow('AUTH-SIM', `Sesión iniciada como ${u.nombre} (${u.rol})`);
  }

  logout() {
    const u = this.user;
    if (!u) return deny('AUTH-01', 'No hay una sesión activa');
    this.audit.record({ tipo: 'LOGOUT', user: u, recurso: 'sesion', operacion: 'cerrar_sesion', resultado: 'PERMITIDO', motivo: 'Cierre de sesión solicitado por el usuario', regla: 'AUTH-SIM' });
    this.currentId = null;
    this.storage.set('sesion', null);
    return allow('AUTH-SIM', 'Sesión cerrada');
  }
}
