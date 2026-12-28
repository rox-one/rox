# syntax=docker/dockerfile:1
#
# The servers of a local RoxD installation. `cargo x local-bundle` fills the
# context: the programs, the libraries from the Nix store they were linked
# with, the extensions catalog, and what prepares a new database and index.
ARG RUNTIME
FROM ${RUNTIME}
COPY nix/store /nix/store
COPY extensions /app/extensions
COPY prepare /app/prepare
COPY out /app/out
