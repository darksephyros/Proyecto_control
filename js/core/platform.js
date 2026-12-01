// Ensambla los módulos. La interfaz usa una instancia persistente (localStorage);
// las pruebas crean instancias aisladas en memoria con un reloj fijo.

import { createStorage } from './storage.js';
import { AuditLog } from '../modules/audit.js';
import { IoTModule } from '../modules/iot.js';
import { NetworkModule } from '../modules/network.js';
import { Session } from './session.js';
import { IdentityModule } from '../modules/identity.js';

export function createPlatform({ persist = true, clock = () => new Date(), prefix } = {}) {
  const storage = createStorage({ persist, prefix });
  const audit = new AuditLog({ storage, clock });
  const directory = new IdentityModule({ storage, audit, clock });
  const session = new Session({ storage, audit, directory });
  const iot = new IoTModule({ storage, audit, clock });
  const network = new NetworkModule({ storage, audit, devices: iot });
  iot.network = network;
  directory.deviceExists = (id) => Boolean(iot.get(id));
  return { storage, audit, directory, identity: directory, session, iot, network, clock };
}
