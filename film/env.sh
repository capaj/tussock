# The workshop of the launch film: everything bloodshot needs that the system lacks lives beside this file.
FILM=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)
R=$FILM/deps/root/usr
export PATH=$FILM/bin:$R/bin:$PATH
export WGPU_HOME=$FILM/deps/wgpu-29
export CPATH=$R/include:$R/include/x86_64-linux-gnu:$R/include/harfbuzz:$R/include/fribidi:$R/include/cairo:/usr/include/freetype2:/usr/include/libpng16
export LIBRARY_PATH=$R/lib/x86_64-linux-gnu
export LD_LIBRARY_PATH=$R/lib/x86_64-linux-gnu:$FILM/deps/wgpu-29/lib
export PKG_CONFIG_PATH=$R/lib/x86_64-linux-gnu/pkgconfig
export CC=$FILM/bin/clang
export BLOOD_CC=$FILM/bin/clang
export TMPDIR=$FILM/tmp
# Path tracing on the processor: long jobs have hung this machine's graphics card before.
export BLOODSHOT_TRACE=cpu
