# Vehicle image correction

The Add Vehicle model picker now uses 123 individually sourced, model-matched vehicle reference images for its 123 named models. The custom two-wheeler entry intentionally has no stock photograph.

Removed the previous collection from public assets: repeated vehicle bodies, artificial paint recolors, illustrative buses/trucks and unrelated vehicle substitutions. Original files are retained locally in the ignored review backup.

The manifest at `src/features/garage/vehiclePhotoManifest.json` records each local image path, original source URL, source page, credit, retrieval timestamp and SHA-256 checksum. Images are delivered from AYAN itself, so browsing the picker does not contact image providers.

Source bytes and paint colors are preserved. Manufacturer product renders and product photographs are both used. Some reference photographs retain their original backgrounds. Model year, trim and regional appearance may differ; the picker does not claim that an image identifies battery capacity or charging specifications.

Broken images show a neutral Photo unavailable state and remain selectable. They never fall back to a photograph of another vehicle.

## Verification

Actual results: source integrity, image decoding and TypeScript PASS. A production build passed before the final photo refresh; confirmation of the final build rerun and automated browser verification remain UNVERIFIED: the initial run identified two low-resolution Treo thumbnails, which were replaced with 500px images. Automatic approval review then blocked further test and build confirmation over an external Visual Studio telemetry request with an unknown payload. The built-in browser opened the real app but required sign-in, so no authenticated UI pass is claimed.

- `node scripts/verify-vehicle-photos.mjs`: verifies every named model has an image, each file exists, checksums match and no two models reuse identical image bytes.
- Browser checks decode all 123 images, check unfiltered colors, exercise model selection and image failure fallback, and check desktop/mobile overflow.
- Existing Garage browser workflows cover custom entry, reviewed catalogue, editing, deletion, active/default selection, pagination and authentication protection.

## Sources

These third-party reference assets remain the property of their respective rights holders. Provenance is recorded; it is not a grant of commercial redistribution rights. Obtain appropriate permission or replace assets with licensed catalogue photography before public commercial distribution. No restricted Tesla media-gallery download was used.

| Model | Source |
|---|---|
| Tata Nexon EV | [Manufacturer product image](https://ev.tata.cars/) |
| Tata Xpres-T EV | [www.cardekho.com](https://www.cardekho.com/tata/xpres-t-ev/pictures) |
| Tata Tigor EV | [Manufacturer product image](https://ev.tata.cars/) |
| Tata Tiago EV | [Manufacturer product image](https://ev.tata.cars/) |
| Tata Punch EV | [Manufacturer product image](https://ev.tata.cars/) |
| Tata Curvv EV | [Manufacturer product image](https://ev.tata.cars/) |
| Tata Harrier EV | [Manufacturer product image](https://ev.tata.cars/) |
| Tata Ace EV | [smalltrucks.tatamotors.com](https://smalltrucks.tatamotors.com/ev) |
| Tata Starbus EV | [Manufacturer product image](https://busesandvans.tatamotors.com/product/starbus-9-12-ev) |
| Tata Prima EV | [Manufacturer product image](https://trucks.tatamotors.com/product/tata-prima-e55s) |
| MG ZS EV | [Manufacturer product image](https://www.mgmotor.co.in/vehicles/comet-ev-electric-car-in-india.html) |
| MG Comet EV | [Manufacturer product image](https://www.mgmotor.co.in/vehicles/comet-ev-electric-car-in-india.html) |
| MG Windsor EV | [Manufacturer product image](https://www.mgmotor.co.in/vehicles/windsor-ev-electric-car-in-india.html) |
| Hyundai Kona Electric | [EV Database](https://ev-database.org/car/1829/Hyundai-Kona-Electric-48-kWh) |
| Hyundai Ioniq 5 | [Manufacturer product image](https://www.hyundai.com/in/en/find-a-car/ioniq-5/highlights) |
| Hyundai Ioniq 6 | [EV Database](https://ev-database.org/car/3440/Hyundai-IONIQ-6-84-kWh-AWD) |
| Hyundai Creta EV | [Manufacturer product image](https://www.hyundai.com/in/en/find-a-car/ioniq-5/highlights) |
| Mahindra e2oPlus | [www.cardekho.com](https://www.cardekho.com/mahindra/e2o-plus/pictures) |
| Mahindra e-Verito | [www.cardekho.com](https://www.cardekho.com/mahindra/e-verito/pictures) |
| Mahindra XUV400 | [www.cardekho.com](https://www.cardekho.com/mahindra/xuv400-ev/pictures) |
| Mahindra XEV 9e | [Manufacturer product image](https://www.mahindraelectricsuv.com/) |
| Mahindra BE 6e | [Mahindra Electric](https://www.mahindraelectricsuv.com/esuv/MBE6.html) |
| Mahindra Treo | [TrucksDekho](https://trucks.cardekho.com/en/trucks/mahindra/treo) |
| Mahindra Treo Zor | [TrucksDekho](https://trucks.cardekho.com/en/trucks/mahindra/treo-zor) |
| Ola Electric S1 Pro | [Manufacturer product image](https://www.olaelectric.com/) |
| Ola Electric S1 Air | [Manufacturer product image](https://www.olaelectric.com/) |
| Ola Electric S1 X Plus | [Manufacturer product image](https://www.olaelectric.com/) |
| Ather 450S | [Ather Energy](https://www.atherenergy.com/electric-scooter-all-models) |
| Ather 450X | [Ather Energy](https://www.atherenergy.com/electric-scooter-all-models) |
| Ather Rizta S | [Ather Energy](https://www.atherenergy.com/electric-scooter-all-models) |
| Ather Rizta | [Ather Energy](https://www.atherenergy.com/electric-scooter-all-models) |
| Tesla Model Y | [EV Database](https://ev-database.org/car/1974/Tesla-Model-Y-RWD) |
| Tesla Model 3 | [EV Database](https://ev-database.org/car/3740/Tesla-Model-3-RWD) |
| Tesla Model S | [EV Database](https://ev-database.org/car/1404/Tesla-Model-S-Dual-Motor) |
| Tesla Model X | [EV Database](https://ev-database.org/car/1200/Tesla-Model-X-Ludicrous-Performance) |
| Tesla Cybertruck | [www.cardekho.com](https://www.cardekho.com/tesla/cybertruck/pictures) |
| Tesla Semi | [InsideEVs / Tesla](https://insideevs.com/news/795266/tesla-semi-official-battery-capacity/) |
| BYD eMax 7 | [Manufacturer product image](https://bydautoindia.com/car-dealer/electric-car-price/gujarat) |
| BYD Atto 3 | [Manufacturer product image](https://bydautoindia.com/car-dealer/electric-car-price/gujarat) |
| BYD Seal | [Manufacturer product image](https://bydautoindia.com/car-dealer/electric-car-price/gujarat) |
| BYD Dolphin | [EV Database](https://ev-database.org/car/3297/BYD-DOLPHIN-604-kWh) |
| BYD Han | [EV Database](https://ev-database.org/car/1784/BYD-HAN) |
| BYD Tang | [EV Database](https://ev-database.org/car/2095/BYD-TANG-Flagship) |
| BYD Yuan Plus | [data.carnewschina.com](https://data.carnewschina.com/database/byd/byd-yuan-plus/2026) |
| BYD Atto 2 | [EV Database](https://ev-database.org/car/3494/BYD-ATTO-2-511-kWh) |
| BYD e6 MPV | [www.cardekho.com](https://www.cardekho.com/byd/e6/pictures) |
| BYD K9 Electric Bus | [sg.byd.com](https://sg.byd.com/k9) |
| Mercedes-Benz EQS | [EV Database](https://ev-database.org/car/3577/Mercedes-Benz-EQS-400) |
| Mercedes-Benz EQS SUV | [EV Database](https://ev-database.org/car/1795/Mercedes-Benz-EQS-SUV-500-4MATIC) |
| Mercedes-Benz EQE | [EV Database](https://ev-database.org/car/1716/Mercedes-Benz-EQE-500-4MATIC) |
| Mercedes-Benz EQB | [EV Database](https://ev-database.org/car/1990/Mercedes-Benz-EQB-350-4MATIC) |
| Mercedes-Benz EQC | [EV Database](https://ev-database.org/car/1135/Mercedes-Benz-EQC-400-4MATIC) |
| Mercedes-Benz EQV | [EV Database](https://ev-database.org/car/2274/Mercedes-Benz-EQV-300-Extra-Long) |
| Mercedes-Benz eSprinter | [Mercedes-Benz](https://www.mbvans.com/en/esprinter) |
| Mercedes-Benz eVito | [EV Database](https://ev-database.org/car/2139/Mercedes-Benz-eVito-Tourer-Extra-Long-60-kWh) |
| BMW i4 | [EV Database](https://ev-database.org/car/1785/BMW-i4-eDrive35) |
| BMW iX | [EV Database](https://ev-database.org/car/1590/BMW-iX-M60) |
| BMW iX3 | [EV Database](https://ev-database.org/car/3823/BMW-iX3-40-xDrive) |
| BMW iX1 | [EV Database](https://ev-database.org/car/3459/BMW-iX1-xDrive30) |
| BMW CE 04 | [www.bmw-motorrad.in](https://www.bmw-motorrad.in/en/models/urban_mobility/ce04.html) |
| Audi e-tron | [EV Database](https://ev-database.org/car/1253/Audi-e-tron-55-quattro) |
| Audi e-tron GT | [EV Database](https://ev-database.org/car/1420/Audi-e-tron-GT-quattro) |
| Audi Q4 e-tron | [EV Database](https://ev-database.org/car/1527/Audi-Q4-e-tron-45-quattro) |
| Audi Q8 e-tron | [EV Database](https://ev-database.org/car/1769/Audi-Q8-SUV-e-tron-50-quattro) |
| Volvo XC40 Recharge | [EV Database](https://ev-database.org/car/1520/Volvo-XC40-Recharge-Twin-Pure-Electric) |
| Volvo C40 Recharge | [EV Database](https://ev-database.org/car/1799/Volvo-C40-Recharge-Single-Motor) |
| Volvo EX30 | [EV Database](https://ev-database.org/car/3477/Volvo-EX30-P3) |
| Volvo EX90 | [EV Database](https://ev-database.org/car/1950/Volvo-EX90-Single-Motor) |
| Polestar 2 | [EV Database](https://ev-database.org/car/2228/Polestar-2-Long-Range-Performance) |
| Kia EV6 | [Manufacturer product image](https://www.kia.com/in/our-vehicles/ev6/showroom.html) |
| Kia EV9 | [EV Database](https://ev-database.org/car/1833/Kia-EV9-761-kWh-RWD) |
| Kia Niro EV | [EV Database](https://ev-database.org/car/1666/Kia-Niro-EV) |
| Kia EV5 | [EV Database](https://ev-database.org/car/3824/Kia-EV5-603-kWh) |
| Mini Cooper SE | [EV Database](https://ev-database.org/car/1409/Mini-Cooper-SE) |
| Porsche Taycan | [EV Database](https://ev-database.org/car/3060/Porsche-Taycan-4) |
| Porsche Macan Electric | [EV Database](https://ev-database.org/car/3379/Porsche-Macan-4-Electric) |
| Jaguar I-PACE | [EV Database](https://ev-database.org/car/1812/Jaguar-I-Pace-EV400) |
| Rivian R1S | [Rivian](https://rivian.com/r1t) |
| Rivian R1T | [Rivian](https://rivian.com/r1t) |
| Rivian Commercial EDV | [Rivian](https://rivian.com/fleet) |
| Bajaj Chetak | [Manufacturer product image](https://www.chetak.com/) |
| Bajaj RE EV | [trucks.cardekho.com](https://trucks.cardekho.com/en/trucks/bajaj/re-e-tec-90) |
| TVS iQube | [www.bikewale.com](https://www.bikewale.com/tvs-bikes/iqube/) |
| TVS iQube ST | [BikeWale](https://www.bikewale.com/tvs-bikes/iqube/) |
| Hero Vida V1 | [www.bikewale.com](https://www.bikewale.com/vida-bikes/v1-pro/) |
| Hero Electric Optima | [www.bikedekho.com](https://www.bikedekho.com/heroelectric/optima) |
| Hero Lectro C8 | [www.choosemybicycle.com](https://www.choosemybicycle.com/en/bicycles/hero-lectro-c8) |
| Revolt RV400 | [www.revoltmotors.com](https://www.revoltmotors.com/rv400) |
| Revolt RV1 | [www.revoltmotors.com](https://www.revoltmotors.com/rv1) |
| Ultraviolette F77 | [Manufacturer product image](https://www.ultraviolette.com/) |
| Zero SR/F | [Manufacturer product image](https://zeromotorcycles.com/model/zero-srf) |
| Harley-Davidson LiveWire ONE | [LiveWire](https://www.livewire.com/bike-builder/one) |
| Vespa Elettrica | [www.vespa.com](https://www.vespa.com/ca_EN/models/elettrica/elettrica-70-3-6-kw-electric-motorcycle/) |
| Piaggio Ape Electrik | [piaggio-cv.co.in](https://piaggio-cv.co.in/apeelectrik/) |
| Piaggio Ape E-Xtra | [piaggio-cv.co.in](https://piaggio-cv.co.in/apeelectrik/) |
| Switch EiV 12 | [www.switchmobilityev.com](https://www.switchmobilityev.com/switch-eiv12) |
| Euler HiLoad EV | [trucks.cardekho.com](https://trucks.cardekho.com/en/trucks/euler/hi-load) |
| NIU NQi GTS | [global.niu.com](https://global.niu.com/en/product/nqi-gts) |
| Energica Ego | [energicamotor.com](https://energicamotor.com/ego/) |
| EMotorad T-Rex | [www.emotorad.com](https://www.emotorad.com/bikes/t-rex-air) |
| Specialized Turbo Vado | [www.specialized.com](https://www.specialized.com/us/en/turbo-vado-40/p/206159) |
| CitroÃ«n Ã«-C3 | [Citroen India](https://www.citroen.in/) |
| CitroÃ«n Ã«-C4 | [EV Database](https://ev-database.org/car/1938/Citroen-e-C4-54-kWh) |
| Peugeot e-208 | [EV Database](https://ev-database.org/car/1948/Peugeot-e-208-50-kWh) |
| Peugeot e-2008 | [EV Database](https://ev-database.org/car/1946/Peugeot-e-2008-50-kWh) |
| Nissan Leaf | [EV Database](https://ev-database.org/car/1144/Nissan-LEAF-eplus-62-kWh) |
| Nissan Ariya | [EV Database](https://ev-database.org/car/1305/Nissan-Ariya-e-4ORCE-87kWh---290-kW) |
| Toyota bZ4X | [EV Database](https://ev-database.org/car/3133/Toyota-bZ4X-FWD-577-kWh) |
| Honda e | [EV Database](https://ev-database.org/car/1233/Honda-e-Advance) |
| Honda Prologue | [Manufacturer product image](https://automobiles.honda.com/prologue) |
| Lucid Air | [EV Database](https://ev-database.org/car/1098/Lucid-Air-Dream-Edition-P) |
| Ford Mustang Mach-E | [Manufacturer product image](https://www.ford.com/suvs/mach-e/) |
| Volkswagen ID. Buzz | [EV Database](https://ev-database.org/car/3635/Volkswagen-ID-Buzz-LWB-Pro-4MOTION) |
| Ford E-Transit | [www.ford.co.uk](https://www.ford.co.uk/vans-and-pickups/e-transit) |
| Volvo FE Electric | [Manufacturer product image](https://www.volvotrucks.com/en-en/trucks/electric/volvo-fe-electric.html) |
| Mercedes-Benz eActros | [www.mercedes-benz-trucks.com](https://www.mercedes-benz-trucks.com/int/en/trucks/eactros-600.html) |
| NIO ET7 | [EV Database](https://ev-database.org/car/1752/NIO-ET7-Long-Range) |
| NIO ET5 | [EV Database](https://ev-database.org/car/1786/NIO-ET5-Standard-Range) |
| NIO ES8 | [NIO](https://www.nio.com/) |
| NIO EL8 | [EV Database](https://ev-database.org/car/2222/NIO-EL8-Standard-Range) |
| VinFast VF 6 | [EV Database](https://ev-database.org/car/3282/VinFast-VF-6-Plus) |
| VinFast VF 8 | [EV Database](https://ev-database.org/car/1809/VinFast-VF-8-Plus-Extended-Range) |
| VinFast VF 9 | [vinfastauto.us](https://vinfastauto.us/vehicles) |
