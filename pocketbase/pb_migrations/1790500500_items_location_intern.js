/// <reference path="../pb_data/types.d.ts" />

// Abholadressen in ein eigenes, verborgenes Feld; location selbst zu verbergen, würde die Eingabe aus den Apps verwerfen.

migrate((app) => {
  const items = app.findCollectionByNameOrId('items');
  if (!items.fields.getByName('location_intern')) {
    items.fields.add(
      new TextField({ name: 'location_intern', max: 120, required: false, hidden: true, presentable: false })
    );
    app.save(items);
  }
  app.db().newQuery("UPDATE items SET location_intern = location, location = '' WHERE location != ''").execute();
}, (app) => {
  const items = app.findCollectionByNameOrId('items');
  if (!items.fields.getByName('location_intern')) return;
  app.db().newQuery("UPDATE items SET location = location_intern WHERE location_intern != ''").execute();
  items.fields.removeByName('location_intern');
  app.save(items);
});
