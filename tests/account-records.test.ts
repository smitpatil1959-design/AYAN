import test from "node:test";
import assert from "node:assert/strict";
import { accountProfile, accountPreferences } from "../src/lib/accountRecords";
const owner = "11111111-1111-4111-8111-111111111111";
const profile = {
  id: owner,
  full_name: "Driver",
  avatar_url: null,
  country_code: "IN",
  preferred_language: "en",
};
const preferences = {
  user_id: owner,
  preferred_currency: "INR",
  preferred_distance_unit: "km",
  preferred_energy_unit: "kWh",
  notification_preferences: {
    product_updates: false,
    journey_reminders: false,
  },
};
test("settings accept complete records for the current owner without substituting defaults", () => {
  assert.equal(accountProfile(profile, owner), profile);
  assert.equal(accountPreferences(preferences, owner), preferences);
});
test("settings reject null and malformed responses with safe recoverable errors", () => {
  for (const value of [null, {}, { ...profile, full_name: null }])
    assert.throws(
      () => accountProfile(value, owner),
      /profile could not be read/,
    );
  for (const value of [
    null,
    {},
    { ...preferences, notification_preferences: null },
    { ...preferences, preferred_currency: "rupees" },
  ])
    assert.throws(
      () => accountPreferences(value, owner),
      /preferences could not be read/,
    );
});
test("settings reject another account's otherwise valid records", () => {
  const other = "22222222-2222-4222-8222-222222222222";
  assert.throws(() => accountProfile(profile, other));
  assert.throws(() => accountPreferences(preferences, other));
});
