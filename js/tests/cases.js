// Casos de prueba de las Partes 7, 8 y 9. Se ejecutan igual en Node (tests/run-tests.mjs)
// y en el navegador (pestaña "Pruebas"). Cada caso usa una plataforma nueva, en memoria,
// con un reloj fijo, para que el resultado sea reproducible.

import { createPlatform } from '../core/platform.js';
import { AuditLog, EVENT_TYPES } from '../modules/audit.js';

// Miércoles 25/11/2026 10:00 (hora de la Ciudad de México) = 16:00 UTC
export const FIXED_NOW = '2026-11-25T16:00:00.000Z';
// Miércoles 25/11/2026 18:30 (fuera del horario del técnico)
export const AFTER_HOURS = '2026-11-26T00:30:00.000Z';

function fresh(iso = FIXED_NOW) {
  const state = { now: new Date(iso) };
  const clock = () => new Date(state.now.getTime());
  const p = createPlatform({ persist: false, clock });
  p.setNow = (s) => { state.now = new Date(s); };
  p.tick = (ms = 1000) => { state.now = new Date(state.now.getTime() + ms); };
  p.u = (id) => p.directory.get(id);
  return p;
}

const out = (r, extra = {}) => ({
  obtenido: r.decision, regla: r.regla, motivo: r.motivo, evento: r.evento || '', ...extra,
});

export const CASES = [
  // ------------------------------------------------------------------ Parte 7
  {
    id: 'IOT-01', parte: 7, caso: '',
    objetivo: 'Un usuario autorizado abre la cerradura del laboratorio',
    configuracion: 'Profesor U-002 activo; IOT-LOCK-01 activo, "abrir" permitido a Profesor',
    accion: 'U-002 solicita "abrir" sobre IOT-LOCK-01',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      const r = p.iot.requestUserOperation(p.u('U-002'), 'IOT-LOCK-01', 'abrir');
      return out(r, { verificacion: `Estado de la cerradura: ${p.iot.get('IOT-LOCK-01').lectura.cerradura}`, ok: p.iot.get('IOT-LOCK-01').lectura.cerradura === 'abierta' });
    },
  },
  {
    id: 'IOT-02', parte: 7, caso: '',
    objetivo: 'Un usuario sin permisos intenta activar un dispositivo',
    configuracion: 'Estudiante U-005; IOT-SENS-01 ("activar" solo Administrador y Técnico)',
    accion: 'U-005 solicita "activar" sobre IOT-SENS-01',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      return out(p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar'));
    },
  },
  {
    id: 'IOT-03', parte: 7, caso: '',
    objetivo: 'Un dispositivo deshabilitado intenta realizar una operación',
    configuracion: 'IOT-LOCK-02 en estado "deshabilitado"',
    accion: 'IOT-LOCK-02 intenta "publicar_evento" hacia SRV-MON-01 (tcp/8883)',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      return out(p.iot.requestDeviceOperation('IOT-LOCK-02', 'publicar_evento', 'SRV-MON-01', 'tcp', 8883));
    },
  },
  {
    id: 'IOT-04', parte: 7, caso: '',
    objetivo: 'Un administrador modifica los permisos de un dispositivo y el cambio se aplica',
    configuracion: 'Administrador U-001; IOT-LOCK-01 permite "abrir" a Estudiante',
    accion: 'U-001 quita a Estudiante del permiso "abrir"; después U-005 intenta abrir',
    esperado: 'PERMITIDO (cambio) y DENEGADO (estudiante)',
    run() {
      const p = fresh();
      const r = p.iot.updatePermissions(p.u('U-001'), 'IOT-LOCK-01', 'abrir', ['Administrador', 'Profesor', 'Técnico']);
      const ev = p.audit.all.at(-1);
      p.tick();
      const r2 = p.iot.requestUserOperation(p.u('U-005'), 'IOT-LOCK-01', 'abrir');
      return {
        obtenido: `${r.decision} y ${r2.decision}`, regla: `${r.regla} / ${r2.regla}`,
        motivo: `${r.motivo}. Luego: ${r2.motivo}`, evento: `${ev.id} (${ev.tipo}) / ${r2.evento}`,
        ok: r.decision === 'PERMITIDO' && r2.decision === 'DENEGADO' && ev.tipo === 'MOD_DISPOSITIVO',
      };
    },
  },
  {
    id: 'IOT-05', parte: 7, caso: '',
    objetivo: 'La operación no autorizada queda registrada en la auditoría',
    configuracion: 'Bitácora vacía',
    accion: 'U-005 intenta "activar" IOT-SENS-01; se busca el evento en la bitácora',
    esperado: 'DENEGADO y evento registrado',
    run() {
      const p = fresh();
      const r = p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar');
      const found = AuditLog.applyFilters(p.audit.all, { usuario: 'U-005', recurso: 'IOT-SENS-01', resultado: 'DENEGADO' });
      return out(r, {
        verificacion: found.length ? `Evento ${found[0].id} · ${EVENT_TYPES[found[0].tipo]}` : 'Sin evento',
        ok: r.decision === 'DENEGADO' && found.length === 1,
      });
    },
  },
  {
    id: 'IOT-06', parte: 7, caso: '',
    objetivo: 'Un dispositivo no confiable no opera sobre un recurso restringido (ABAC)',
    configuracion: 'IOT-SENS-02 con confiable=false; SRV-MON-01 restringido',
    accion: 'IOT-SENS-02 intenta "publicar_evento" hacia SRV-MON-01',
    esperado: 'DENEGADO',
    run() { return out(fresh().iot.requestDeviceOperation('IOT-SENS-02', 'publicar_evento', 'SRV-MON-01', 'tcp', 8883)); },
  },
  {
    id: 'IOT-07', parte: 7, caso: 'P03',
    objetivo: 'Un técnico da mantenimiento a un equipo asignado dentro de su horario',
    configuracion: 'Técnico U-004 (horario 07:00–15:00, L–V) con IOT-SENS-01 asignado; miércoles 10:00',
    accion: 'U-004 solicita "desactivar" y luego "activar" IOT-SENS-01',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      const a = p.iot.requestUserOperation(p.u('U-004'), 'IOT-SENS-01', 'desactivar');
      p.tick();
      const b = p.iot.requestUserOperation(p.u('U-004'), 'IOT-SENS-01', 'activar');
      return { ...out(b), obtenido: a.decision === b.decision ? b.decision : `${a.decision}/${b.decision}`, evento: `${a.evento}, ${b.evento}` };
    },
  },
  {
    id: 'IOT-08', parte: 7, caso: 'P04',
    objetivo: 'Un técnico no puede operar un equipo que no tiene asignado (ReBAC)',
    configuracion: 'U-004 no tiene asignado IOT-MON-01',
    accion: 'U-004 solicita "reiniciar" IOT-MON-01',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.iot.requestUserOperation(p.u('U-004'), 'IOT-MON-01', 'reiniciar')); },
  },
  {
    id: 'IOT-09', parte: 7, caso: 'P13',
    objetivo: 'Un técnico no puede dar mantenimiento fuera de su horario (ABAC)',
    configuracion: 'Miércoles 18:30; horario de U-004 07:00–15:00',
    accion: 'U-004 solicita "desactivar" IOT-SENS-01',
    esperado: 'DENEGADO',
    run() { const p = fresh(AFTER_HOURS); return out(p.iot.requestUserOperation(p.u('U-004'), 'IOT-SENS-01', 'desactivar')); },
  },
  {
    id: 'IOT-10', parte: 7, caso: 'P14',
    objetivo: 'Un técnico intenta darse permisos de administrador sobre un dispositivo (escalamiento)',
    configuracion: 'U-004 sin el permiso dispositivos:administrar',
    accion: 'U-004 intenta cambiar los permisos de "abrir" en IOT-LOCK-02',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.iot.updatePermissions(p.u('U-004'), 'IOT-LOCK-02', 'abrir', ['Técnico'])); },
  },
  {
    id: 'IOT-11', parte: 7, caso: 'P11',
    objetivo: 'Una solicitud sin sesión no accede a un dispositivo',
    configuracion: 'Sin sesión iniciada',
    accion: 'Solicitud anónima de "abrir" IOT-LOCK-01',
    esperado: 'DENEGADO',
    run() { return out(fresh().iot.requestUserOperation(null, 'IOT-LOCK-01', 'abrir')); },
  },
  {
    id: 'IOT-12', parte: 7, caso: 'P15',
    objetivo: 'Conocer o inventar un identificador no concede acceso',
    configuracion: 'No existe el dispositivo IOT-LOCK-99',
    accion: 'Administrador U-001 solicita "abrir" IOT-LOCK-99',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.iot.requestUserOperation(p.u('U-001'), 'IOT-LOCK-99', 'abrir')); },
  },
  {
    id: 'IOT-13', parte: 7, caso: 'P07',
    objetivo: 'Una cuenta deshabilitada no opera dispositivos',
    configuracion: 'Estudiante U-007 con estado "deshabilitado"',
    accion: 'U-007 solicita "abrir" IOT-LOCK-01',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.iot.requestUserOperation(p.u('U-007'), 'IOT-LOCK-01', 'abrir')); },
  },
  // ------------------------------------------------------------------ Parte 8
  {
    id: 'RED-01', parte: 8, caso: 'P08',
    objetivo: 'Condición 1: estudiantes sin acceso al segmento de administración',
    configuracion: 'U-005 en EST-PC-01 (VLAN 30)',
    accion: 'EST-PC-01 → ADM-PC-01 (VLAN 10) tcp/22',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.network.userAccess(p.u('U-005'), 'ADM-PC-01', 'tcp', 22)); },
  },
  {
    id: 'RED-02', parte: 8, caso: 'P10',
    objetivo: 'Condición 2: un dispositivo IoT no inicia conexiones hacia administración',
    configuracion: 'IOT-SENS-01 (VLAN 40) activo y confiable',
    accion: 'IOT-SENS-01 intenta "conectar" a ADM-PC-01 (VLAN 10) tcp/443',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      const r = p.iot.requestDeviceOperation('IOT-SENS-01', 'conectar', 'ADM-PC-01', 'tcp', 443);
      const acl = r.motivos.find((m) => m.regla.startsWith('ACL-'));
      return out(r, { regla: r.motivos.map((m) => m.regla).join(' + '), ok: r.decision === 'DENEGADO' && acl?.regla === 'ACL-20' });
    },
  },
  {
    id: 'RED-03', parte: 8, caso: '',
    objetivo: 'Condición 3: profesores acceden a los servicios académicos autorizados',
    configuracion: 'U-002 en PROF-PC-01 (VLAN 20)',
    accion: 'PROF-PC-01 → SRV-ACAD-01 (VLAN 50) tcp/443',
    esperado: 'PERMITIDO',
    run() { const p = fresh(); return out(p.network.userAccess(p.u('U-002'), 'SRV-ACAD-01', 'tcp', 443)); },
  },
  {
    id: 'RED-04', parte: 8, caso: '',
    objetivo: 'Condición 4: administración consulta los recursos de los segmentos a su cargo',
    configuracion: 'U-001 en ADM-PC-01 (VLAN 10)',
    accion: 'ADM-PC-01 → SRV-MON-01 (VLAN 50) tcp/22',
    esperado: 'PERMITIDO',
    run() { const p = fresh(); return out(p.network.userAccess(p.u('U-001'), 'SRV-MON-01', 'tcp', 22)); },
  },
  {
    id: 'RED-05', parte: 8, caso: '',
    objetivo: 'Condición 5: equipos de estudiantes sin acceso al servidor de administración',
    configuracion: 'U-005 en EST-PC-01 (VLAN 30)',
    accion: 'EST-PC-01 → SRV-ADM-01 (VLAN 50) tcp/443',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.network.userAccess(p.u('U-005'), 'SRV-ADM-01', 'tcp', 443)); },
  },
  {
    id: 'RED-06', parte: 8, caso: 'P01',
    objetivo: 'Un estudiante usa el servicio académico permitido',
    configuracion: 'U-005 en EST-PC-01 (VLAN 30)',
    accion: 'EST-PC-01 → SRV-ACAD-01 tcp/443',
    esperado: 'PERMITIDO',
    run() { const p = fresh(); return out(p.network.userAccess(p.u('U-005'), 'SRV-ACAD-01', 'tcp', 443)); },
  },
  {
    id: 'RED-07', parte: 8, caso: '',
    objetivo: 'Un puerto no autorizado se bloquea por la denegación por defecto',
    configuracion: 'U-002 en PROF-PC-01',
    accion: 'PROF-PC-01 → SRV-ACAD-01 tcp/3389 (RDP)',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.network.userAccess(p.u('U-002'), 'SRV-ACAD-01', 'tcp', 3389)); },
  },
  {
    id: 'RED-08', parte: 8, caso: '',
    objetivo: 'Los dispositivos IoT están aislados entre sí',
    configuracion: 'Administrador U-001 usa el simulador',
    accion: 'Simular IOT-SENS-01 → IOT-LOCK-01 tcp/443',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.network.simulate(p.u('U-001'), { origen: 'IOT-SENS-01', destino: 'IOT-LOCK-01', protocolo: 'tcp', puerto: 443 })); },
  },
  {
    id: 'RED-09', parte: 8, caso: 'P02',
    objetivo: 'Un estudiante no puede modificar las políticas de red',
    configuracion: 'U-005 sin el permiso red:administrar',
    accion: 'U-005 intenta deshabilitar ACL-10',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      const r = p.network.setRuleEnabled(p.u('U-005'), 'ACL-10', false);
      return out(r, { verificacion: `ACL-10 habilitada: ${p.network.rules.find((x) => x.id === 'ACL-10').habilitada}` });
    },
  },
  {
    id: 'RED-10', parte: 8, caso: '',
    objetivo: 'Ni el administrador puede quitar la denegación por defecto',
    configuracion: 'U-001 con red:administrar',
    accion: 'U-001 intenta deshabilitar ACL-99',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.network.setRuleEnabled(p.u('U-001'), 'ACL-99', false)); },
  },
  {
    id: 'RED-11', parte: 8, caso: '',
    objetivo: 'El administrador agrega una regla ACL y esta se aplica',
    configuracion: 'U-001; PROF-PC-01 → SRV-ACAD-01 tcp/8080 denegado por ACL-99',
    accion: 'U-001 agrega ACL-33 (permitir VLAN 20 → SRV-ACAD-01 tcp/8080) y se repite la comunicación',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      const antes = p.network.evaluateFlow({ origen: 'PROF-PC-01', destino: 'SRV-ACAD-01', protocolo: 'tcp', puerto: 8080 });
      const a = p.network.addRule(p.u('U-001'), { id: 'ACL-33', accion: 'permitir', origen: { tipo: 'vlan', valores: [20] }, destino: { tipo: 'host', valores: ['SRV-ACAD-01'] }, protocolo: 'tcp', puertos: [8080], descripcion: 'Prueba: servicio académico alterno' });
      const r = p.network.userAccess(p.u('U-002'), 'SRV-ACAD-01', 'tcp', 8080);
      return out(r, { verificacion: `Antes: ${antes.decision} (${antes.regla}); alta de regla: ${a.decision}` });
    },
  },
  {
    id: 'RED-12', parte: 8, caso: '',
    objetivo: 'Se validan las entradas del simulador',
    configuracion: 'U-001 usa el simulador',
    accion: 'Simular PROF-PC-01 → SRV-ACAD-01 tcp/70000',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.network.simulate(p.u('U-001'), { origen: 'PROF-PC-01', destino: 'SRV-ACAD-01', protocolo: 'tcp', puerto: 70000 })); },
  },
  {
    id: 'RED-13', parte: 8, caso: 'P09',
    objetivo: 'Un dispositivo IoT realiza una operación autorizada a través de la red',
    configuracion: 'IOT-SENS-01 activo y confiable; ACL-22 permite VLAN 40 → SRV-MON-01 tcp/8883',
    accion: 'IOT-SENS-01 "publicar_evento" hacia SRV-MON-01 tcp/8883',
    esperado: 'PERMITIDO',
    run() { return out(fresh().iot.requestDeviceOperation('IOT-SENS-01', 'publicar_evento', 'SRV-MON-01', 'tcp', 8883)); },
  },
  // ------------------------------------------------------------------ Parte 9
  {
    id: 'AUD-01', parte: 9, caso: '',
    objetivo: 'Se registran los ocho tipos de evento mínimos (más la modificación de usuarios) con todos sus campos',
    configuracion: 'Plataforma nueva',
    accion: 'Secuencia: login, acceso permitido, acceso denegado, cambio de usuario, cambio de rol, cambio de ACL, cambio de dispositivo, intento no autorizado, logout',
    esperado: '9/9 tipos y campos completos',
    run() {
      const p = fresh();
      p.session.login('U-001'); p.tick();
      p.iot.requestUserOperation(p.u('U-001'), 'IOT-LOCK-01', 'abrir'); p.tick();
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-MON-01', 'leer'); p.tick();
      p.directory.update(p.u('U-001'), 'U-005', { grupos: ['G-CA-01', 'G-CA-02'] }); p.tick();
      p.directory.assignRole(p.u('U-001'), 'U-003', 'Técnico'); p.tick();
      p.network.setRuleEnabled(p.u('U-001'), 'ACL-31', false); p.tick();
      p.iot.updateDevice(p.u('U-001'), 'IOT-LOCK-02', { estado: 'activo' }); p.tick();
      p.iot.updatePermissions(p.u('U-005'), 'IOT-LOCK-01', 'abrir', ['Estudiante']); p.tick();
      p.session.logout();
      const tipos = new Set(p.audit.all.map((e) => e.tipo));
      const faltan = Object.keys(EVENT_TYPES).filter((t) => !tipos.has(t));
      const campos = ['id', 'fecha', 'identidad', 'recurso', 'operacion', 'resultado', 'motivo'];
      const incompletos = p.audit.all.filter((e) => campos.some((c) => e[c] === undefined || e[c] === ''));
      const n = Object.keys(EVENT_TYPES).length - faltan.length;
      return {
        obtenido: `${n}/${Object.keys(EVENT_TYPES).length} tipos; ${incompletos.length} eventos incompletos`, regla: '—',
        motivo: faltan.length ? `Faltan: ${faltan.join(', ')}` : `Tipos: ${[...tipos].join(', ')}`,
        evento: `${p.audit.all[0].id} … ${p.audit.all.at(-1).id}`, ok: !faltan.length && !incompletos.length,
      };
    },
  },
  {
    id: 'AUD-02', parte: 9, caso: 'P05',
    objetivo: 'El auditor consulta los registros',
    configuracion: 'Bitácora con eventos; Auditor U-006',
    accion: 'U-006 consulta la auditoría',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar'); p.tick();
      const r = p.audit.query(p.u('U-006'), {});
      return out(r, { verificacion: `${r.eventos.length} evento(s) devueltos`, evento: p.audit.all.at(-1).id });
    },
  },
  {
    id: 'AUD-03', parte: 9, caso: 'P06',
    objetivo: 'El auditor no puede eliminar registros',
    configuracion: 'Bitácora con EVT-000001; Auditor U-006',
    accion: 'U-006 intenta eliminar EVT-000001',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar'); p.tick();
      const r = p.audit.delete(p.u('U-006'), 'EVT-000001');
      const sigue = p.audit.all.some((e) => e.id === 'EVT-000001');
      const ev = p.audit.all.at(-1);
      return out(r, { evento: `${ev.id} (${ev.tipo})`, verificacion: `EVT-000001 sigue en la bitácora: ${sigue}`, ok: r.decision === 'DENEGADO' && sigue && ev.tipo === 'INTENTO_ADMIN_NO_AUTORIZADO' });
    },
  },
  {
    id: 'AUD-04', parte: 9, caso: '',
    objetivo: 'Ni el administrador puede modificar un registro (separación de responsabilidades)',
    configuracion: 'Bitácora con EVT-000001; Administrador U-001',
    accion: 'U-001 intenta cambiar el resultado de EVT-000001 a PERMITIDO',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar'); p.tick();
      const r = p.audit.update(p.u('U-001'), 'EVT-000001', { resultado: 'PERMITIDO' });
      return out(r, { verificacion: `Resultado de EVT-000001: ${p.audit.all[0].resultado}`, evento: p.audit.all.at(-1).id });
    },
  },
  {
    id: 'AUD-05', parte: 9, caso: '',
    objetivo: 'Un estudiante no puede consultar la auditoría',
    configuracion: 'Estudiante U-005 sin auditoria:consultar',
    accion: 'U-005 consulta la auditoría',
    esperado: 'DENEGADO',
    run() { const p = fresh(); const r = p.audit.query(p.u('U-005'), {}); return out(r, { evento: p.audit.all.at(-1).id }); },
  },
  {
    id: 'AUD-06', parte: 9, caso: '',
    objetivo: 'Los filtros por usuario, fecha, recurso y resultado devuelven solo lo que corresponde',
    configuracion: '4 eventos en horas distintas',
    accion: 'Aplicar cada filtro y contar coincidencias',
    esperado: 'usuario=1, fecha=2, recurso=3, resultado=2',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-002'), 'IOT-LOCK-01', 'abrir'); p.tick(3600e3);
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar'); p.tick(3600e3);
      p.network.userAccess(p.u('U-001'), 'SRV-MON-01', 'tcp', 22); p.tick(3600e3);
      p.iot.requestUserOperation(p.u('U-004'), 'IOT-MON-01', 'reiniciar');
      const F = (f) => AuditLog.applyFilters(p.audit.all, f).length;
      const c = {
        usuario: F({ usuario: 'U-005' }),
        fecha: F({ desde: '2026-11-25T17:00:00Z', hasta: '2026-11-25T18:30:00Z' }),
        recurso: F({ recurso: 'dispositivo/' }),
        resultado: F({ resultado: 'DENEGADO' }),
      };
      const txt = `usuario=${c.usuario}, fecha=${c.fecha}, recurso=${c.recurso}, resultado=${c.resultado}`;
      return { obtenido: txt, regla: '—', motivo: 'Conteos por filtro', evento: '', ok: txt === this.esperado };
    },
  },
  {
    id: 'AUD-07', parte: 9, caso: '',
    objetivo: 'Se detecta la alteración de un registro fuera de la aplicación',
    configuracion: 'Bitácora íntegra con 3 eventos',
    accion: 'Se edita una copia de lo almacenado (DENEGADO → PERMITIDO) y se verifica la cadena de hashes',
    esperado: 'Íntegra antes; alteración detectada después',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-002'), 'IOT-LOCK-01', 'abrir'); p.tick();
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar'); p.tick();
      p.iot.requestUserOperation(p.u('U-002'), 'IOT-LOCK-01', 'cerrar');
      const antes = p.audit.verifyIntegrity();
      const copia = JSON.parse(JSON.stringify(p.audit.all));
      copia[1].resultado = 'PERMITIDO';
      const despues = p.audit.verifyIntegrity(copia);
      const borrado = p.audit.verifyIntegrity(JSON.parse(JSON.stringify(p.audit.all)).filter((_, i) => i !== 1));
      return {
        obtenido: `${antes.ok ? 'Íntegra' : 'Rota'}; ${despues.ok ? 'no detectada' : `alteración detectada en ${despues.id}`}; ${borrado.ok ? 'borrado no detectado' : 'borrado detectado'}`,
        regla: 'SHA-256 encadenado', motivo: despues.motivo || '', evento: '', ok: antes.ok && !despues.ok && !borrado.ok,
      };
    },
  },
  {
    id: 'AUD-08', parte: 9, caso: '',
    objetivo: 'El auditor exporta la bitácora y un estudiante no puede hacerlo',
    configuracion: 'Bitácora con eventos',
    accion: 'U-006 exporta CSV; U-005 intenta exportar',
    esperado: 'PERMITIDO y DENEGADO',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-002'), 'IOT-LOCK-01', 'abrir'); p.tick();
      const a = p.audit.export(p.u('U-006'), 'csv');
      const b = p.audit.export(p.u('U-005'), 'csv');
      const lineas = a.contenido ? a.contenido.split('\n').length : 0;
      return { obtenido: `${a.decision} y ${b.decision}`, regla: `${a.regla} / ${b.regla}`, motivo: `CSV con ${lineas} líneas (encabezado + eventos). ${b.motivo}`, evento: p.audit.all.at(-1).id, ok: a.decision === 'PERMITIDO' && b.decision === 'DENEGADO' && lineas >= 2 };
    },
  },
  {
    id: 'AUD-09', parte: 9, caso: '',
    objetivo: 'Los eventos no pueden alterarse desde el código de la aplicación',
    configuracion: 'Evento EVT-000001 en memoria',
    accion: 'Asignar evento.resultado = "PERMITIDO" directamente',
    esperado: 'Error (objeto congelado)',
    run() {
      const p = fresh();
      p.iot.requestUserOperation(p.u('U-005'), 'IOT-SENS-01', 'activar');
      let error = 'sin error';
      try { p.audit.all[0].resultado = 'PERMITIDO'; } catch (e) { error = e.constructor.name; }
      return { obtenido: error === 'TypeError' ? 'Error (objeto congelado)' : error, regla: 'Object.freeze', motivo: `Resultado conservado: ${p.audit.all[0].resultado}`, evento: 'EVT-000001', ok: error === 'TypeError' && p.audit.all[0].resultado === 'DENEGADO' };
    },
  },
  {
    id: 'AUD-10', parte: 9, caso: '',
    objetivo: 'Un cambio de política y un intento administrativo no autorizado generan alerta crítica',
    configuracion: 'Bitácora vacía',
    accion: 'U-001 deshabilita ACL-31; U-005 intenta deshabilitar ACL-10; U-002 abre IOT-LOCK-01',
    esperado: 'crítica, crítica, info',
    run() {
      const p = fresh();
      p.network.setRuleEnabled(p.u('U-001'), 'ACL-31', false); p.tick();
      p.network.setRuleEnabled(p.u('U-005'), 'ACL-10', false); p.tick();
      p.iot.requestUserOperation(p.u('U-002'), 'IOT-LOCK-01', 'abrir');
      const sev = p.audit.all.map((e) => e.severidad).join(', ');
      const crit = AuditLog.applyFilters(p.audit.all, { severidad: 'crítica' }).map((e) => EVENT_TYPES[e.tipo]).join(' / ');
      return { obtenido: sev, regla: 'SEVERITY', motivo: `Alertas críticas: ${crit}`, evento: `${p.audit.all[0].id} … ${p.audit.all.at(-1).id}`, ok: sev === this.esperado };
    },
  },
  // ------------------------------------------------------------------ Parte 3 · Identidades (sección #9)
  {
    id: 'ID-01', parte: 3, caso: '',
    objetivo: 'El administrador registra un usuario con los atributos obligatorios',
    configuracion: 'Administrador U-001; 8 identidades',
    accion: 'U-001 registra a "Diego Vargas" (Estudiante, Ciencias de la Computación, grupo G-CA-01)',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      const r = p.directory.register(p.u('U-001'), { nombre: 'Diego Vargas', upn: 'diego.vargas@lab-fcc.example', rol: 'Estudiante', departamento: 'Ciencias de la Computación', equipo: 'EST-PC-01', grupos: ['G-CA-01'] });
      const u = r.usuario || {};
      return out(r, { verificacion: `${u.id} · estado ${u.estado} · registro ${u.fechaRegistro} · nivel ${u.nivelAcceso}`, ok: r.decision === 'PERMITIDO' && u.id === 'U-009' && u.estado === 'activo' && u.fechaRegistro === '2026-11-25' && u.nivelAcceso === 1 });
    },
  },
  {
    id: 'ID-02', parte: 3, caso: '',
    objetivo: 'El administrador consulta todos los usuarios',
    configuracion: '8 identidades, ninguna dada de baja',
    accion: 'U-001 consulta la lista de usuarios',
    esperado: 'PERMITIDO (8 usuarios)',
    run() { const p = fresh(); const r = p.directory.query(p.u('U-001')); return out(r, { obtenido: `${r.decision} (${r.usuarios.length} usuarios)` }); },
  },
  {
    id: 'ID-03', parte: 3, caso: '',
    objetivo: 'Un profesor solo ve a los estudiantes de los grupos que imparte (ReBAC)',
    configuracion: 'U-002 imparte G-CA-01; U-005 está en G-CA-01; U-007 y U-008 en G-CA-02',
    accion: 'U-002 consulta la lista de usuarios',
    esperado: 'U-002, U-005',
    run() { const p = fresh(); const r = p.directory.query(p.u('U-002')); return out(r, { obtenido: r.usuarios.map((u) => u.id).join(', ') }); },
  },
  {
    id: 'ID-04', parte: 3, caso: 'P12',
    objetivo: 'Un profesor no puede consultar a un estudiante de otro grupo (ReBAC)',
    configuracion: 'U-008 está inscrito en G-CA-02, que imparte U-003',
    accion: 'U-002 consulta el perfil de U-008',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.directory.view(p.u('U-002'), 'U-008')); },
  },
  {
    id: 'ID-05', parte: 3, caso: '',
    objetivo: 'Un estudiante solo ve su propio perfil',
    configuracion: 'Estudiante U-005 sin el permiso usuarios:consultar',
    accion: 'U-005 consulta la lista de usuarios',
    esperado: 'U-005',
    run() { const p = fresh(); const r = p.directory.query(p.u('U-005')); return out(r, { obtenido: r.usuarios.map((u) => u.id).join(', ') }); },
  },
  {
    id: 'ID-06', parte: 3, caso: '',
    objetivo: 'El administrador modifica la información de un usuario',
    configuracion: 'U-005 inscrito en G-CA-01',
    accion: 'U-001 cambia los grupos de U-005 a G-CA-01 y G-CA-02',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      const r = p.directory.update(p.u('U-001'), 'U-005', { grupos: ['G-CA-01', 'G-CA-02'] });
      return out(r, { verificacion: `Grupos de U-005: ${p.u('U-005').grupos.join(', ')}` });
    },
  },
  {
    id: 'ID-07', parte: 3, caso: '',
    objetivo: 'Un profesor no puede modificar la información de un estudiante',
    configuracion: 'U-002 imparte el grupo de U-005, pero no tiene usuarios:modificar',
    accion: 'U-002 intenta cambiar el nombre de U-005',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      const r = p.directory.update(p.u('U-002'), 'U-005', { nombre: 'Otro Nombre' });
      return out(r, { verificacion: `Nombre de U-005: ${p.u('U-005').nombre}` });
    },
  },
  {
    id: 'ID-08', parte: 3, caso: 'P07',
    objetivo: 'El administrador desactiva una cuenta y esa cuenta deja de tener acceso',
    configuracion: 'U-005 activo',
    accion: 'U-001 desactiva U-005; U-005 intenta iniciar sesión y abrir IOT-LOCK-01',
    esperado: 'PERMITIDO, luego DENEGADO y DENEGADO',
    run() {
      const p = fresh();
      const a = p.directory.setStatus(p.u('U-001'), 'U-005', 'deshabilitado'); p.tick();
      const b = p.session.login('U-005'); p.tick();
      const c = p.iot.requestUserOperation(p.u('U-005'), 'IOT-LOCK-01', 'abrir');
      return { obtenido: `${a.decision}, luego ${b.decision} y ${c.decision}`, regla: `${a.regla} / ${b.regla} / ${c.regla}`, motivo: `${a.motivo}. Login: ${b.motivo}`, evento: a.evento, ok: a.decision === 'PERMITIDO' && b.decision === 'DENEGADO' && c.decision === 'DENEGADO' };
    },
  },
  {
    id: 'ID-09', parte: 3, caso: '',
    objetivo: 'El administrador reactiva una cuenta deshabilitada',
    configuracion: 'U-007 deshabilitado',
    accion: 'U-001 activa U-007; U-007 inicia sesión',
    esperado: 'PERMITIDO y PERMITIDO',
    run() {
      const p = fresh();
      const a = p.directory.setStatus(p.u('U-001'), 'U-007', 'activo'); p.tick();
      const b = p.session.login('U-007');
      return { obtenido: `${a.decision} y ${b.decision}`, regla: `${a.regla} / ${b.regla}`, motivo: a.motivo, evento: a.evento, ok: a.decision === 'PERMITIDO' && b.decision === 'PERMITIDO' };
    },
  },
  {
    id: 'ID-10', parte: 3, caso: '',
    objetivo: 'El administrador asigna un rol; el nivel de acceso se ajusta al nuevo rol',
    configuracion: 'U-008 es Estudiante (nivel 1)',
    accion: 'U-001 asigna el rol Técnico a U-008',
    esperado: 'PERMITIDO',
    run() {
      const p = fresh();
      const r = p.directory.assignRole(p.u('U-001'), 'U-008', 'Técnico');
      const ev = p.audit.all.at(-1);
      return out(r, { verificacion: `Rol ${p.u('U-008').rol}, nivel ${p.u('U-008').nivelAcceso}; evento ${ev.tipo} (${ev.severidad})`, ok: r.decision === 'PERMITIDO' && p.u('U-008').nivelAcceso === 2 && ev.tipo === 'MOD_ROLES' });
    },
  },
  {
    id: 'ID-11', parte: 3, caso: 'P14',
    objetivo: 'Un estudiante intenta darse el rol de Administrador (escalamiento de privilegios)',
    configuracion: 'U-005 sin usuarios:asignar_rol',
    accion: 'U-005 intenta asignarse el rol Administrador',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      const r = p.directory.assignRole(p.u('U-005'), 'U-005', 'Administrador');
      const ev = p.audit.all.at(-1);
      return out(r, { verificacion: `Rol de U-005: ${p.u('U-005').rol}; evento ${ev.tipo} (${ev.severidad})`, ok: r.decision === 'DENEGADO' && p.u('U-005').rol === 'Estudiante' && ev.severidad === 'crítica' });
    },
  },
  {
    id: 'ID-12', parte: 3, caso: '',
    objetivo: 'Ni el administrador puede cambiar su propio rol (separación de responsabilidades)',
    configuracion: 'U-001 Administrador',
    accion: 'U-001 intenta asignarse el rol Auditor',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.directory.assignRole(p.u('U-001'), 'U-001', 'Auditor')); },
  },
  {
    id: 'ID-13', parte: 3, caso: '',
    objetivo: 'Ni el administrador puede desactivar su propia cuenta',
    configuracion: 'U-001 es el único Administrador activo',
    accion: 'U-001 intenta desactivar U-001',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.directory.setStatus(p.u('U-001'), 'U-001', 'deshabilitado')); },
  },
  {
    id: 'ID-14', parte: 3, caso: '',
    objetivo: 'No se puede cambiar el rol por la vía de "modificar información" (asignación masiva)',
    configuracion: 'Administrador U-001',
    accion: 'U-001 envía { rol: "Administrador" } como modificación de U-005',
    esperado: 'DENEGADO',
    run() {
      const p = fresh();
      const r = p.directory.update(p.u('U-001'), 'U-005', { rol: 'Administrador' });
      return out(r, { verificacion: `Rol de U-005: ${p.u('U-005').rol}` });
    },
  },
  {
    id: 'ID-15', parte: 3, caso: '',
    objetivo: 'La plataforma no acepta ni guarda contraseñas',
    configuracion: 'Administrador U-001',
    accion: 'U-001 registra un usuario incluyendo el campo "password"; se revisa todo lo almacenado',
    esperado: 'DENEGADO y sin credenciales guardadas',
    run() {
      const p = fresh();
      const r = p.directory.register(p.u('U-001'), { nombre: 'Prueba Uno', upn: 'prueba.uno@lab-fcc.example', rol: 'Estudiante', departamento: 'Ciencias de la Computación', password: 'Secreto123' });
      const guardado = JSON.stringify(p.directory.list());
      const limpio = !/pass|contrase|secreto123/i.test(guardado);
      return out(r, { obtenido: `${r.decision}${limpio ? ' y sin credenciales guardadas' : ' pero hay credenciales'}`, ok: r.decision === 'DENEGADO' && limpio });
    },
  },
  {
    id: 'ID-16', parte: 3, caso: '',
    objetivo: 'Se validan las entradas del registro',
    configuracion: 'Administrador U-001',
    accion: 'U-001 registra un usuario con nombre "<script>alert(1)</script>"',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.directory.register(p.u('U-001'), { nombre: '<script>alert(1)</script>', upn: 'x.y@lab-fcc.example', rol: 'Estudiante', departamento: 'Ciencias de la Computación' })); },
  },
  {
    id: 'ID-17', parte: 3, caso: '',
    objetivo: 'Eliminar un usuario es una baja lógica que conserva la trazabilidad',
    configuracion: 'U-008 activo con eventos en la bitácora',
    accion: 'U-008 inicia sesión; U-001 lo da de baja; se consulta la lista y U-008 intenta iniciar sesión',
    esperado: 'PERMITIDO; fuera de la lista; login DENEGADO',
    run() {
      const p = fresh();
      p.session.login('U-008'); p.session.logout(); p.tick();
      const r = p.directory.remove(p.u('U-001'), 'U-008'); p.tick();
      const lista = p.directory.query(p.u('U-001')).usuarios.map((u) => u.id);
      const login = p.session.login('U-008');
      const eventos = AuditLog.applyFilters(p.audit.all, { usuario: 'U-008' }).length;
      const txt = `${r.decision}; ${lista.includes('U-008') ? 'en la lista' : 'fuera de la lista'}; login ${login.decision}`;
      return { obtenido: txt, regla: r.regla, motivo: `${r.motivo}. Eventos de U-008 conservados: ${eventos}`, evento: r.evento, ok: txt === this.esperado && eventos >= 2 };
    },
  },
  {
    id: 'ID-18', parte: 3, caso: '',
    objetivo: 'Cada rol consulta los permisos de su propio rol; solo Administrador y Auditor ven los de otros roles',
    configuracion: 'U-005 Estudiante, U-006 Auditor',
    accion: 'U-005 consulta Estudiante y Administrador; U-006 consulta Administrador',
    esperado: 'PERMITIDO, DENEGADO, PERMITIDO',
    run() {
      const p = fresh();
      const a = p.directory.rolePermissions(p.u('U-005'), 'Estudiante');
      const b = p.directory.rolePermissions(p.u('U-005'), 'Administrador');
      const c = p.directory.rolePermissions(p.u('U-006'), 'Administrador');
      return { obtenido: `${a.decision}, ${b.decision}, ${c.decision}`, regla: `${a.regla} / ${b.regla} / ${c.regla}`, motivo: `Estudiante: ${a.permisos.length} permiso(s); Administrador: ${c.permisos.length} permisos`, evento: '' };
    },
  },
  {
    id: 'ID-19', parte: 3, caso: '',
    objetivo: 'El auditor tiene acceso de solo lectura a las identidades',
    configuracion: 'Auditor U-006 con usuarios:consultar pero sin usuarios:crear',
    accion: 'U-006 consulta los usuarios y luego intenta registrar uno',
    esperado: 'PERMITIDO y DENEGADO',
    run() {
      const p = fresh();
      const a = p.directory.query(p.u('U-006'));
      const b = p.directory.register(p.u('U-006'), { nombre: 'Nuevo Usuario', upn: 'nuevo.usuario@lab-fcc.example', rol: 'Auditor', departamento: 'Contraloría Interna' });
      return { obtenido: `${a.decision} y ${b.decision}`, regla: `${a.regla} / ${b.regla}`, motivo: b.motivo, evento: p.audit.all.at(-1).id };
    },
  },
  {
    id: 'ID-20', parte: 3, caso: 'P11',
    objetivo: 'Sin sesión no se consultan identidades',
    configuracion: 'Sin sesión iniciada',
    accion: 'Consulta anónima de la lista de usuarios',
    esperado: 'DENEGADO',
    run() { const p = fresh(); return out(p.directory.query(null)); },
  },

];

/** Ejecuta todos los casos (o los de una parte) y devuelve la tabla de resultados. */
export function runCases(parte = null) {
  return CASES.filter((c) => parte === null || c.parte === parte).map((c) => {
    try {
      const r = c.run();
      const paso = r.ok !== undefined ? r.ok : r.obtenido === c.esperado;
      return {
        id: c.id, parte: c.parte, caso: c.caso, objetivo: c.objetivo, configuracion: c.configuracion,
        accion: c.accion, esperado: c.esperado, ...r, paso,
      };
    } catch (e) {
      return { id: c.id, parte: c.parte, caso: c.caso, objetivo: c.objetivo, configuracion: c.configuracion, accion: c.accion, esperado: c.esperado, obtenido: `ERROR: ${e.message}`, paso: false };
    }
  });
}
