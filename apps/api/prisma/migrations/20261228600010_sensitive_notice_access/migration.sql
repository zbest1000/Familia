-- The app clears the notice when the person has seen it. See "User" in schema.prisma.
--
-- On its own, because it must follow the restricted_reason migration, which takes away all
-- changes of "User" and gives back only the columns it names, whenever that runs again.
GRANT UPDATE ("sensitiveNoticeAt") ON "User" TO familia_app;
