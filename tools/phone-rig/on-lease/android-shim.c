// Two things that Postgres asks of Linux and Android does not have. Loaded into the test server's own
// programs only (Postgres and Node on the leased emulator).
//  - System V shared memory: Postgres takes one small piece, to notice a second server on the same
//    data. Its children inherit it, so plain shared memory does the same here.
//  - /etc/passwd: initdb and Node ask for the name of the user.
typedef unsigned long size_t;
extern void *mmap(void *, size_t, int, int, int, long);
extern int munmap(void *, size_t);
extern int *__errno_location(void);

static struct { void *at; size_t size; } pieces[64];
static int count;

int shmget(int key, size_t size, int flags) {
  (void)key; (void)flags;
  if (count == 64) { *__errno_location() = 28; return -1; }
  void *at = mmap(0, size, 3 /* read, write */, 0x21 /* shared, anonymous */, -1, 0);
  if (at == (void *)-1) return -1;
  pieces[count].at = at;
  pieces[count].size = size;
  return count++;
}
void *shmat(int id, const void *where, int flags) {
  (void)where; (void)flags;
  if (id < 0 || id >= count) { *__errno_location() = 22; return (void *)-1; }
  return pieces[id].at;
}
int shmdt(const void *at) {
  for (int i = 0; i < count; i++) if (pieces[i].at == at) return munmap(pieces[i].at, pieces[i].size);
  *__errno_location() = 22;
  return -1;
}
/** Removing always works. Asking about one from an earlier server says that it is gone. */
int shmctl(int id, int command, void *out) {
  (void)id; (void)out;
  if (command == 0) return 0;
  *__errno_location() = 22;
  return -1;
}

struct passwd { char *name, *password; unsigned uid, gid; char *gecos, *home, *shell; };
static struct passwd me = {"rig", "x", 0, 0, "", "/data/local/tmp/rig", "/system/bin/sh"};
struct passwd *getpwuid(unsigned uid) { me.uid = uid; me.gid = uid; return &me; }
int getpwuid_r(unsigned uid, struct passwd *out, char *buffer, size_t size, struct passwd **result) {
  (void)buffer; (void)size;
  me.uid = uid; me.gid = uid;
  *out = me;
  *result = out;
  return 0;
}
