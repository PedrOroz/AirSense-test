set -euo pipefail

cert_dir="certs"
thing_name="airsense-uno-01"

mkdir -p "$cert_dir"

if [ ! -f "$cert_dir/$thing_name.key" ]; then
  openssl genrsa -out "$cert_dir/$thing_name.key" 2048
fi

openssl req -new -key "$cert_dir/$thing_name.key" -out "$cert_dir/$thing_name.csr" -subj "/CN=$thing_name"
