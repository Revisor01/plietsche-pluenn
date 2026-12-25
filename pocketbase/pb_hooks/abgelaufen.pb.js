/// <reference path="../pb_data/types.d.ts" />

// Die Apps schicken ein abgelaufenes Token auch beim Anmelden mit; ohne diesen Schritt weist PocketBase ab 0.42 selbst die Neuanmeldung mit 401 ab.
routerUse((e) => {
  if (!e.auth) e.request.header.del('Authorization');
  return e.next();
});
