/* Amarok Car — fleet, prices, places, options.
   PRIX D'EXEMPLE (en DH) : à remplacer par les vrais tarifs de l'agence avant la mise en ligne.
   day = prix par jour de base ; le site applique la dégressivité ci-dessous. */
window.AMK = window.AMK || {};
AMK.EUR = 10.8;            // 1 € ≈ 10,8 DH (affichage en euros, à ajuster)
AMK.PHONE = '+212661119654';
AMK.PHONE_TXT = '+212 661 119 654';
AMK.MAIL = 'amarokcar@gmail.com';
AMK.ADDR = '146 Avenue Abderrahim Bouabid, Agadir';
AMK.MAPS = 'https://www.google.com/maps/search/?api=1&query=AMAROK%20DRIVE%20146%20Avenue%20Abderrahim%20Bouabid%20Agadir';
AMK.FB = 'https://www.facebook.com/amarokcar/';
// dégressivité selon la durée (jours) : 1-2, 3-6, 7-14, 15-29, 30 et plus (exemple). Un séjour plus court ne coûte jamais plus cher que le palier suivant.
AMK.TIERS = [[1, 1], [3, .92], [7, .85], [15, .78], [30, .6]];
// cat: eco | city | suv | family | van | premium
AMK.CARS = [
  { id: 'clio', name: 'Renault Clio', cat: 'eco', gear: 'man', seats: 5, doors: 5, bags: 2, fuel: 'petrol', day: 350, top: 1 },
  { id: 'sandero', name: 'Dacia Sandero', cat: 'eco', gear: 'man', seats: 5, doors: 5, bags: 2, fuel: 'diesel', day: 300, top: 2 },
  { id: 'clio-bva', name: 'Renault Clio 5 BVA', cat: 'eco', gear: 'auto', seats: 5, doors: 5, bags: 2, fuel: 'petrol', day: 380, top: 3 },
  { id: 'duster', name: 'Dacia Duster', cat: 'suv', gear: 'man', seats: 5, doors: 5, bags: 3, fuel: 'diesel', day: 450 },
  { id: 'logan', name: 'Dacia Logan', cat: 'eco', gear: 'man', seats: 5, doors: 4, bags: 3, fuel: 'diesel', day: 300 },
  { id: 'logan-bva', name: 'Dacia Logan BVA', cat: 'eco', gear: 'auto', seats: 5, doors: 4, bags: 3, fuel: 'petrol', day: 350 },
  { id: 'fiat500', name: 'Fiat 500', cat: 'city', gear: 'man', seats: 4, doors: 3, bags: 1, fuel: 'petrol', day: 400 },
  { id: 'tucson', name: 'Hyundai Tucson', cat: 'suv', gear: 'auto', seats: 5, doors: 5, bags: 3, fuel: 'diesel', day: 700 },
  { id: 't-roc', name: 'Volkswagen T‑Roc', cat: 'suv', gear: 'auto', seats: 5, doors: 5, bags: 3, fuel: 'petrol', day: 650 },
  { id: '3008', name: 'Peugeot 3008', cat: 'suv', gear: 'auto', seats: 5, doors: 5, bags: 3, fuel: 'diesel', day: 700 },
  { id: 'sportage', name: 'Kia Sportage', cat: 'suv', gear: 'auto', seats: 5, doors: 5, bags: 3, fuel: 'diesel', day: 600 },
  { id: 'express', name: 'Dacia / Renault Express', cat: 'van', gear: 'man', seats: 2, doors: 4, bags: 5, fuel: 'diesel', day: 400 },
  { id: 'lodgy', name: 'Dacia Lodgy', cat: 'family', gear: 'man', seats: 7, doors: 5, bags: 3, fuel: 'diesel', day: 450 },
  { id: 'touareg', name: 'Volkswagen Touareg', cat: 'premium', gear: 'auto', seats: 5, doors: 5, bags: 4, fuel: 'diesel', day: 1100 },
  { id: 'scudo', name: 'Fiat Scudo', cat: 'family', gear: 'man', seats: 9, doors: 4, bags: 6, fuel: 'diesel', day: 950 },
  { id: 'corsa', name: 'Opel Corsa', cat: 'eco', gear: 'man', seats: 5, doors: 5, bags: 2, fuel: 'petrol', day: 350 },
  { id: '208', name: 'Peugeot 208', cat: 'eco', gear: 'man', seats: 5, doors: 5, bags: 2, fuel: 'petrol', day: 350 },
  { id: 'duster-bva', name: 'Dacia Duster BVA', cat: 'suv', gear: 'auto', seats: 5, doors: 5, bags: 3, fuel: 'diesel', day: 500 },
  { id: 'duster-4x4', name: 'Dacia Duster 4x4', cat: 'suv', gear: 'man', seats: 5, doors: 5, bags: 3, fuel: 'diesel', day: 600 },
  { id: 'tiguan', name: 'Volkswagen Tiguan', cat: 'suv', gear: 'auto', seats: 5, doors: 5, bags: 4, fuel: 'diesel', day: 750 },
  { id: 'skoda', name: 'Škoda Octavia', cat: 'family', gear: 'auto', seats: 5, doors: 5, bags: 4, fuel: 'diesel', day: 550 },
  { id: 'dfsk-e5', name: 'DFSK E5 PHEV', cat: 'suv', gear: 'auto', seats: 7, doors: 5, bags: 3, fuel: 'phev', day: 850 },
  { id: 'master', name: 'Renault Master', cat: 'van', gear: 'man', seats: 3, doors: 4, bags: 10, fuel: 'diesel', day: 1100 },
  { id: 'landcruiser', name: 'Toyota Land Cruiser', cat: 'premium', gear: 'auto', seats: 7, doors: 5, bags: 4, fuel: 'diesel', day: 1900 }
];
AMK.FEATURED = ['clio-bva', 'duster', 'duster-4x4', 't-roc', 'tiguan', 'dfsk-e5'];
AMK.DEPOSIT = { eco: 5000, city: 5000, suv: 8000, family: 6000, van: 8000, premium: 20000 }; // caution (exemple)
// lieux de prise en charge : id, nom, type (air = aéroport)
AMK.PLACES = [
  ['air', 'Aéroport Agadir Al Massira', 'air'],
  ['agence', 'Agence Amarok Car, Agadir', 'agency'],
  ['hotel', 'Hôtel ou adresse à Agadir', 'home'],
  ['taghazout', 'Taghazout / Tamraght', 'city'],
  ['tiznit', 'Tiznit', 'city'], ['mirleft', 'Mirleft', 'city'], ['essaouira', 'Essaouira', 'city'],
  ['marrakech', 'Marrakech', 'city'], ['casablanca', 'Casablanca', 'city'], ['eljadida', 'El Jadida', 'city'], ['rabat', 'Rabat', 'city']
];
// options (prix d'exemple, par jour sauf "once")
AMK.OPTS = [
  { id: 'driver', ic: 'users', day: 50, free: 1 },
  { id: 'baby', ic: 'baby', day: 30 },
  { id: 'child', ic: 'seat', day: 30 },
  { id: 'booster', ic: 'boost', day: 20 },
  { id: 'cover', ic: 'shield', day: 80 },
  { id: 'wifi', ic: 'wifi', day: 40 },
  { id: 'fuel', ic: 'fuel', once: 600 }
];
// location longue durée : 1 mois = même prix que 30 jours dans la recherche ; puis une remise selon la durée (exemple)
AMK.LT = { durs: [[1, 0], [3, .10], [6, .20], [12, .30]], kmYear: 30000 };
