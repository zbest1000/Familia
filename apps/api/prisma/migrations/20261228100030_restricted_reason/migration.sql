-- The app may change every column of "User" but restrictedReason, so that nothing it runs can
-- lift a restriction. app.restrict_my_account() sets it. A column that is added later must
-- be granted by name, as here, before the app can change it.
--
-- On its own, because it must follow the roles migration whenever that runs again.
REVOKE UPDATE ON "User" FROM familia_app;
GRANT UPDATE (
  id, email, phone, "passwordHash", "firstName", "lastName", "dateOfBirth", "sexAtBirth",
  "genderIdentity", "bloodType", "preferredUnits", "primaryLanguage", timezone, "privacyLevel",
  country, "createdAt", "updatedAt", "deletedAt"
) ON "User" TO familia_app;
