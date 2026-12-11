// Test commit for #215: proves the lint CI job fails on a lint error. Reverted in the next commit.
const a = 1;
const a = 2;
if (a == NaN) console.log(a);
