/** Synthetic OCPI data only. No real operator station is seeded by these fixtures. */
export function vdyutFixture(now = Date.now()) {
  const changed = new Date(now - 86400000).toISOString(),
    snapshot = new Date(now - 1000).toISOString();
  const connector = (id: string) => ({
    id,
    standard: "IEC_62196_T2_COMBO",
    format: "CABLE",
    power_type: "DC",
    max_voltage: 1000,
    max_amperage: 160,
    max_electric_power: 160000,
    tariff_ids: ["SYNTHETIC-INR"],
    last_updated: changed,
  });
  return {
    snapshot,
    locations: [
      {
        country_code: "IN",
        party_id: "VDY",
        id: "fixture_station",
        publish: true,
        name: "SYNTHETIC OPERATOR TEST LOCATION",
        address: "Fixture address",
        city: "Fixture city",
        country: "IND",
        coordinates: { latitude: "20.0", longitude: "74.0" },
        time_zone: "Asia/Kolkata",
        opening_times: { twentyfourseven: true },
        last_updated: changed,
        evses: [
          {
            uid: "fixture_gun_1",
            status: "AVAILABLE",
            last_updated: changed,
            connectors: [connector("1")],
          },
          {
            uid: "fixture_gun_2",
            status: "CHARGING",
            last_updated: changed,
            connectors: [connector("1")],
          },
        ],
      },
    ],
    tariffs: [
      {
        country_code: "IN",
        party_id: "VDY",
        id: "SYNTHETIC-INR",
        currency: "INR",
        tariff_alt_text: [
          { language: "en", text: "₹25.96 per kWh, 18% GST included" },
        ],
        elements: [
          {
            price_components: [
              { type: "ENERGY", price: 22, vat: 18, step_size: 1 },
            ],
          },
        ],
        last_updated: changed,
      },
    ],
  };
}
