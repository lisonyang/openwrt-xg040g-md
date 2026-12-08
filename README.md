# OpenWrt Clean-Room Build for Nokia XG-040G-MD (AN7581)

Clean-room upstream `OpenWrt main` (`Linux 6.18.x`) firmware builder for **Nokia XG-040G-MD (UBI)** (`nokia,xg-040g-md-ubi`), tailored for pure wired 2.5G primary router + Tailscale subnet gateway + USB modem host usage.

## Highlights

- **Pure Upstream OpenWrt (`main`)**: Includes latest Airoha `AN7581` USB PHY, `airoha_ppe` hardware flow offloading, SerDes, and thermal patches without legacy/PON bloat.
- **Reversible UBI Layout**: Targets `nokia,xg-040g-md-ubi` (`fit` + `rootfs_data`), leaving `bl2`, `fip`, `ubootenv`, `bosa`, and `ri` untouched — standard `sysupgrade` remains bidirectionally compatible with PonWrt/OpenWrt UBI FIT images.
- **Built-in Manifest (`configs/xg-040g-md.config`)**:
  - `firewall4` + `kmod-nft-offload` + `kmod-nf-flow` + `kmod-nft-tproxy` + `kmod-nft-bridge` + `kmod-nf-conntrack-bridge`
  - `kmod-tcp-bbr` + `kmod-tun` + `kmod-wireguard`
  - `dnsmasq-full` (`dhcp`, `dhcpv6`, `nftset`)
  - `luci-light` + Chinese translations + `ucode-mod-{uci,ubus,fs}`
  - `tailscale` (compiled into read-only SquashFS, saving `/overlay` flash)
  - `curl`, `htop` (without `lm-sensors`), `nano`, `ethtool-full`, `tcpdump`, `iperf3`, `conntrack`, `ip-full`, `usbutils`, `zram-swap`
- **Built-in `files/`**:
  - `luci-app-mesh-topology` (zero-hardcoded SVG LAN/Mesh topology view)
  - `lib/upgrade/keep.d/xg040gmd-services` & `uci-defaults` compatibility helpers

## Post-Upgrade Recommendation

If migrating from an older configuration where `br-lan` used a hardcoded placeholder MAC (`02:00:11:22:33:44`), remove the manual `macaddr` override on `br-lan` so `airoha_ppe` aligns cleanly with the factory MAC address prefix.
