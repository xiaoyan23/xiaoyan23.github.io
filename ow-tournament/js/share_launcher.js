/* 赛事模拟器 · 局域网启动包生成器（由 tools/share_server.py 生成，勿手改 PY_B64）
 * 任何用户从网页下载 zip → 解压 → 双击 bat，即可在本机开局域网共享，同网络设备均可观看。 */
var ShareLauncher = (function () {
  'use strict';
  var PY_B64 = ["IyAtKi0gY29kaW5nOiB1dGYtOCAtKi0KIiIi6LWb5LqL5qih5ouf5ZmoIMK3IOWxgOWfn+e9keWPquivu+WFseS6q+acjeWKoe+8iOS7heacrOacui/lkIwgV2ktRmnvvIzkuI3lj5HluIPliLDnur/kuIrvvIkKCuWPjOWHu+mhueebruagueebruW9leeahOOAjOWQr+WKqOWxgOWfn+e9keWFseS6qy5iYXTjgI3lkK/liqjjgIIK5o+Q5L6b6Z2Z5oCB6aG16Z2iICsgL2FwaS9zaGFyZSDlj6ror7vlv6vnhacgKyBTU0Ug5a6e5pe25o6o6YCB77yb6KeC5LyX6aG16Z2i5omT5byAID9zaGFyZT025L2N56CBIOWNs+i/m+WFpeWPquivu+aooeW8j+OAggoiIiIKaW1wb3J0IGpzb24KaW1wb3J0IG9zCmltcG9ydCBxdWV1ZQppbXBvcnQgc29ja2V0CmltcG9ydCBzeXMKaW1wb3J0IHRocmVhZGluZwppbXBvcnQgdGltZQpmcm9tIGh0dHAuc2VydmVyIGltcG9ydCBCYXNlSFRUUFJlcXVlc3RIYW5kbGVyLCBUaHJlYWRpbmdIVFRQU2VydmVyCmZyb20gdXJsbGliLnBhcnNlIGltcG9ydCB1cmxwYXJzZSwgcGFyc2VfcXMsIHVucXVvdGUKClJPT1QgPSBvcy5wYXRoLmRpcm5hbWUob3MucGF0aC5kaXJuYW1lKG9zLnBhdGguYWJzcGF0aChfX2ZpbGVfXykpKQpQT1JUID0gMCAgIyDnlLEgbWFpbigpIOiHquWKqOmAieaLqeWPr+eUqOerr+WPo++8iDg3NjV+ODc3Ne+8iQpTVEFURSA9IHsiY29kZSI6ICIiLCAic25hcCI6IE5vbmUsICJ0cyI6IDB9CkdVRVNTRVMgPSBbXSAgICAgICAjIOinguS8l+ernueMnO+8iOS7heWGheWtmO+8jOS4jeWGmei1m+S6i+aVsOaNru+8iQpTVUJTID0gW10gICAgICAgICAgIyBbKGNvZGUsIHF1ZXVlLlF1ZXVlKV0KTE9DSyA9IHRocmVhZGluZy5Mb2NrKCkKCk1JTUUgPSB7CiAgICAiLmh0bWwiOiAidGV4dC9odG1sOyBjaGFyc2V0PXV0Zi04IiwgIi5qcyI6ICJhcHBsaWNhdGlvbi9qYXZhc2NyaXB0OyBjaGFyc2V0PXV0Zi04IiwKICAgICIuY3NzIjogInRleHQvY3NzOyBjaGFyc2V0PXV0Zi04IiwgIi5qc29uIjogImFwcGxpY2F0aW9uL2pzb247IGNoYXJzZXQ9dXRmLTgiLAogICAgIi5wbmciOiAiaW1hZ2UvcG5nIiwgIi5qcGciOiAiaW1hZ2UvanBlZyIsICIuanBlZyI6ICJpbWFnZS9qcGVnIiwKICAgICIuc3ZnIjogImltYWdlL3N2Zyt4bWwiLCAiLmljbyI6ICJpbWFnZS94LWljb24iLCAiLndvZmYyIjogImZvbnQvd29mZjIiLAogICAgIi50eHQiOiAidGV4dC9wbGFpbjsgY2hhcnNldD11dGYtOCIsCn0KCgpkZWYgbGFuX2lwcygpOgogICAgaXBzID0gW10KICAgIHRyeToKICAgICAgICBzID0gc29ja2V0LnNvY2tldChzb2NrZXQuQUZfSU5FVCwgc29ja2V0LlNPQ0tfREdSQU0pCiAgICAgICAgcy5jb25uZWN0KCgiOC44LjguOCIsIDgwKSkKICAgICAgICBpcHMuYXBwZW5kKHMuZ2V0c29ja25hbWUoKVswXSkKICAgICAgICBzLmNsb3NlKCkKICAgIGV4Y2VwdCBFeGNlcHRpb246CiAgICAgICAgcGFzcwogICAgdHJ5OgogICAgICAgIGZvciBpbmZvIGluIHNvY2tldC5nZXRhZGRyaW5mbyhzb2NrZXQuZ2V0aG9zdG5hbWUoKSwgTm9uZSwgc29ja2V0LkFGX0lORVQpOgogICAgICAgICAgICBpcCA9IGluZm9bNF1bMF0KICAgICAgICAgICAgaWYgaXAgbm90IGluIGlwcyBhbmQgbm90IGlwLnN0YXJ0c3dpdGgoIjEyNy4iKToKICAgICAgICAgICAgICAgIGlwcy5hcHBlbmQoaXApCiAgICBleGNlcHQgRXhjZXB0aW9uOgogICAgICAgIHBhc3MKICAgIHJldHVybiBpcHMgb3IgWyIxMjcuMC4wLjEiXQoKCmRlZiBub3RpZnkob2JqKToKICAgIHJhdyA9IGpzb24uZHVtcHMob2JqLCBlbnN1cmVfYXNjaWk9RmFsc2UpCiAgICBjb2RlID0gb2JqLmdldCgiY29kZSIsICIiKQogICAgd2l0aCBMT0NLOgogICAgICAgIGZvciBzdWJfY29kZSwgcSBpbiBTVUJTWzpdOgogICAgICAgICAgICBpZiBub3Qgc3ViX2NvZGUgb3Igbm90IGNvZGUgb3Igc3ViX2NvZGUgPT0gY29kZToKICAgICAgICAgICAgICAgIHRyeToKICAgICAgICAgICAgICAgICAgICBxLnB1dF9ub3dhaXQocmF3KQogICAgICAgICAgICAgICAgZXhjZXB0IEV4Y2VwdGlvbjoKICAgICAgICAgICAgICAgICAgICBwYXNzCgoKY2xhc3MgSGFuZGxlcihCYXNlSFRUUFJlcXVlc3RIYW5kbGVyKToKICAgIHByb3RvY29sX3ZlcnNpb24gPSAiSFRUUC8xLjEiCgogICAgZGVmIGxvZ19tZXNzYWdlKHNlbGYsIGZtdCwgKmFyZ3MpOgogICAgICAgIGlmICIvYXBpLyIgaW4gc2VsZi5wYXRoOgogICAgICAgICAgICBzeXMuc3RkZXJyLndyaXRlKCJbc2hhcmVdICIgKyAoZm10ICUgYXJncykgKyAiXG4i", "KQoKICAgIGRlZiBfY29ycyhzZWxmKToKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4iLCAiKiIpCiAgICAgICAgc2VsZi5zZW5kX2hlYWRlcigiQWNjZXNzLUNvbnRyb2wtQWxsb3ctTWV0aG9kcyIsICJHRVQsIFBPU1QsIE9QVElPTlMiKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkFjY2Vzcy1Db250cm9sLUFsbG93LUhlYWRlcnMiLCAiQ29udGVudC1UeXBlIikKCiAgICBkZWYgX2pzb24oc2VsZiwgb2JqLCBjb2RlPTIwMCk6CiAgICAgICAgYm9keSA9IGpzb24uZHVtcHMob2JqLCBlbnN1cmVfYXNjaWk9RmFsc2UpLmVuY29kZSgidXRmLTgiKQogICAgICAgIHNlbGYuc2VuZF9yZXNwb25zZShjb2RlKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtVHlwZSIsICJhcHBsaWNhdGlvbi9qc29uOyBjaGFyc2V0PXV0Zi04IikKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb250ZW50LUxlbmd0aCIsIHN0cihsZW4oYm9keSkpKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNhY2hlLUNvbnRyb2wiLCAibm8tc3RvcmUiKQogICAgICAgIHNlbGYuX2NvcnMoKQogICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQogICAgICAgIHNlbGYud2ZpbGUud3JpdGUoYm9keSkKCiAgICBkZWYgX2JvZHkoc2VsZik6CiAgICAgICAgbiA9IGludChzZWxmLmhlYWRlcnMuZ2V0KCJDb250ZW50LUxlbmd0aCIpIG9yIDApCiAgICAgICAgaWYgbiA8PSAwIG9yIG4gPiA4ICogMTAyNCAqIDEwMjQ6CiAgICAgICAgICAgIHJldHVybiB7fQogICAgICAgIHRyeToKICAgICAgICAgICAgcmV0dXJuIGpzb24ubG9hZHMoc2VsZi5yZmlsZS5yZWFkKG4pLmRlY29kZSgidXRmLTgiKSkKICAgICAgICBleGNlcHQgRXhjZXB0aW9uOgogICAgICAgICAgICByZXR1cm4ge30KCiAgICBkZWYgZG9fT1BUSU9OUyhzZWxmKToKICAgICAgICBzZWxmLnNlbmRfcmVzcG9uc2UoMjA0KQogICAgICAgIHNlbGYuX2NvcnMoKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtTGVuZ3RoIiwgIjAiKQogICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQoKICAgIGRlZiBkb19HRVQoc2VsZik6CiAgICAgICAgdSA9IHVybHBhcnNlKHNlbGYucGF0aCkKICAgICAgICBwYXRoID0gdS5wYXRoCiAgICAgICAgcXMgPSBwYXJzZV9xcyh1LnF1ZXJ5KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvcGluZyI6CiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBUcnVlLCAicG9ydCI6IHNlbGYuc2VydmVyLnNlcnZlcl9wb3J0LCAibGFuSXBzIjogbGFuX2lwcygpLCAic2hhcmluZyI6IGJvb2woU1RBVEVbImNvZGUiXSl9KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvc2hhcmUiOgogICAgICAgICAgICBjb2RlID0gKHFzLmdldCgiY29kZSIpIG9yIFsiIl0pWzBdCiAgICAgICAgICAgIHdpdGggTE9DSzoKICAgICAgICAgICAgICAgIHNuYXAgPSBTVEFURVsic25hcCJdIGlmIChTVEFURVsiY29kZSJdIGFuZCAobm90IGNvZGUgb3IgY29kZSA9PSBTVEFURVsiY29kZSJdKSkgZWxzZSBOb25lCiAgICAgICAgICAgICAgICBncyA9IEdVRVNTRVNbOl0gaWYgKFNUQVRFWyJjb2RlIl0gYW5kIChub3QgY29kZSBvciBjb2RlID09IFNUQVRFWyJjb2RlIl0pKSBlbHNlIFtdCiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBib29sKHNuYXApLCAic25hcCI6IHNuYXAsICJndWVzc2VzIjogZ3N9KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvc2hhcmUvc3RyZWFtIjoKICAgICAgICAgICAgY29kZSA9IChxcy5nZXQoImNvZGUiKSBvciBbIiJdKVswXQogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBzbmFwID0gU1RBVEVbInNuYXAiXSBpZiAoU1RBVEVbImNvZGUiXSBhbmQgKG5vdCBjb2RlIG9yIGNvZGUgPT0gU1RBVEVbImNvZGUiXSkpIGVsc2UgTm9uZQogICAgICAgICAgICBxID0gcXVldWUuUXVldWUoKQogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBTVUJTLmFwcGVuZCgoY29kZSwgcSkpCiAgICAgICAgICAgIHNlbGYuc2VuZF9yZXNwb25zZSgyMDApCiAgICAgICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtVHlwZSIsICJ0ZXh0L2V2ZW50LXN0cmVhbTsgY2hhcnNldD11dGYtOCIpCiAgICAgICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNhY2hlLUNvbnRyb2wiLCAibm8tY2FjaGUiKQogICAgICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb25uZWN0aW9uIiwg", "ImtlZXAtYWxpdmUiKQogICAgICAgICAgICBzZWxmLl9jb3JzKCkKICAgICAgICAgICAgc2VsZi5lbmRfaGVhZGVycygpCiAgICAgICAgICAgIHRyeToKICAgICAgICAgICAgICAgIGlmIHNuYXA6CiAgICAgICAgICAgICAgICAgICAgc2VsZi53ZmlsZS53cml0ZSgoImRhdGE6ICIgKyBqc29uLmR1bXBzKHNuYXAsIGVuc3VyZV9hc2NpaT1GYWxzZSkgKyAiXG5cbiIpLmVuY29kZSgidXRmLTgiKSkKICAgICAgICAgICAgICAgICAgICBzZWxmLndmaWxlLmZsdXNoKCkKICAgICAgICAgICAgICAgIHdoaWxlIFRydWU6CiAgICAgICAgICAgICAgICAgICAgdHJ5OgogICAgICAgICAgICAgICAgICAgICAgICBkYXRhID0gcS5nZXQodGltZW91dD0xNSkKICAgICAgICAgICAgICAgICAgICAgICAgc2VsZi53ZmlsZS53cml0ZSgoImRhdGE6ICIgKyBkYXRhICsgIlxuXG4iKS5lbmNvZGUoInV0Zi04IikpCiAgICAgICAgICAgICAgICAgICAgZXhjZXB0IHF1ZXVlLkVtcHR5OgogICAgICAgICAgICAgICAgICAgICAgICBzZWxmLndmaWxlLndyaXRlKGIiOiBwaW5nXG5cbiIpCiAgICAgICAgICAgICAgICAgICAgc2VsZi53ZmlsZS5mbHVzaCgpCiAgICAgICAgICAgIGV4Y2VwdCBFeGNlcHRpb246CiAgICAgICAgICAgICAgICBwYXNzCiAgICAgICAgICAgIGZpbmFsbHk6CiAgICAgICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICAgICAgdHJ5OgogICAgICAgICAgICAgICAgICAgICAgICBTVUJTLnJlbW92ZSgoY29kZSwgcSkpCiAgICAgICAgICAgICAgICAgICAgZXhjZXB0IFZhbHVlRXJyb3I6CiAgICAgICAgICAgICAgICAgICAgICAgIHBhc3MKICAgICAgICAgICAgcmV0dXJuCgogICAgICAgIHJlbCA9IHVucXVvdGUocGF0aCkubHN0cmlwKCIvIikgb3IgImluZGV4Lmh0bWwiCiAgICAgICAgZnVsbCA9IG9zLnBhdGgucmVhbHBhdGgob3MucGF0aC5qb2luKFJPT1QsIHJlbCkpCiAgICAgICAgdHJ5OgogICAgICAgICAgICBpZiBvcy5wYXRoLmNvbW1vbnBhdGgoW1JPT1QsIGZ1bGxdKSAhPSBST09UOgogICAgICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJlcnIiOiAiZm9yYmlkZGVuIn0sIDQwMykKICAgICAgICBleGNlcHQgVmFsdWVFcnJvcjoKICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJlcnIiOiAiZm9yYmlkZGVuIn0sIDQwMykKICAgICAgICBpZiBub3Qgb3MucGF0aC5pc2ZpbGUoZnVsbCk6CiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsiZXJyIjogIm5vdCBmb3VuZCJ9LCA0MDQpCiAgICAgICAgZXh0ID0gb3MucGF0aC5zcGxpdGV4dChmdWxsKVsxXS5sb3dlcigpCiAgICAgICAgZGF0YSA9IG9wZW4oZnVsbCwgInJiIikucmVhZCgpCiAgICAgICAgc2VsZi5zZW5kX3Jlc3BvbnNlKDIwMCkKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb250ZW50LVR5cGUiLCBNSU1FLmdldChleHQsICJhcHBsaWNhdGlvbi9vY3RldC1zdHJlYW0iKSkKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb250ZW50LUxlbmd0aCIsIHN0cihsZW4oZGF0YSkpKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNhY2hlLUNvbnRyb2wiLCAibm8tY2FjaGUiKQogICAgICAgIHNlbGYuX2NvcnMoKQogICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQogICAgICAgIHNlbGYud2ZpbGUud3JpdGUoZGF0YSkKCiAgICBkZWYgZG9fUE9TVChzZWxmKToKICAgICAgICB1ID0gdXJscGFyc2Uoc2VsZi5wYXRoKQogICAgICAgIGJvZHkgPSBzZWxmLl9ib2R5KCkKICAgICAgICBjb2RlID0gc3RyKGJvZHkuZ2V0KCJjb2RlIikgb3IgIiIpCiAgICAgICAgaWYgdS5wYXRoID09ICIvYXBpL3NoYXJlL29wZW4iOgogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBTVEFURVsiY29kZSJdID0gY29kZQogICAgICAgICAgICAgICAgU1RBVEVbInNuYXAiXSA9IE5vbmUKICAgICAgICAgICAgICAgIFNUQVRFWyJ0cyJdID0gdGltZS50aW1lKCkKICAgICAgICAgICAgICAgIEdVRVNTRVNbOl0gPSBbXQogICAgICAgICAgICByZXR1cm4gc2VsZi5fanNvbih7Im9rIjogVHJ1ZSwgImNvZGUiOiBjb2RlfSkKICAgICAgICBpZiB1LnBhdGggPT0gIi9hcGkvc2hhcmUvcHVzaCI6CiAgICAgICAgICAgIHNuYXAgPSBib2R5LmdldCgic25hcCIpCiAgICAgICAgICAgIGlmIG5vdCBpc2luc3RhbmNlKHNuYXAsIGRpY3QpIG9yIG5vdCBzbmFwLmdldCgiZGIiKToKICAgICAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBGYWxzZSwgImVy", "ciI6ICJiYWQgc25hcCJ9LCA0MDApCiAgICAgICAgICAgIHdpdGggTE9DSzoKICAgICAgICAgICAgICAgIGlmIFNUQVRFWyJjb2RlIl0gIT0gY29kZToKICAgICAgICAgICAgICAgICAgICByZXR1cm4gc2VsZi5fanNvbih7Im9rIjogRmFsc2UsICJlcnIiOiAibm90IG9wZW4ifSwgNDA5KQogICAgICAgICAgICAgICAgU1RBVEVbInNuYXAiXSA9IHNuYXAKICAgICAgICAgICAgICAgIFNUQVRFWyJ0cyJdID0gdGltZS50aW1lKCkKICAgICAgICAgICAgbm90aWZ5KHNuYXApCiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBUcnVlfSkKICAgICAgICBpZiB1LnBhdGggPT0gIi9hcGkvc2hhcmUvZ3Vlc3MiOgogICAgICAgICAgICBnID0gYm9keS5nZXQoImd1ZXNzIikKICAgICAgICAgICAgaWYgbm90IGlzaW5zdGFuY2UoZywgZGljdCk6CiAgICAgICAgICAgICAgICByZXR1cm4gc2VsZi5fanNvbih7Im9rIjogRmFsc2UsICJlcnIiOiAiYmFkIGd1ZXNzIn0sIDQwMCkKICAgICAgICAgICAgd2l0aCBMT0NLOgogICAgICAgICAgICAgICAgaWYgU1RBVEVbImNvZGUiXSAhPSBjb2RlOgogICAgICAgICAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBGYWxzZSwgImVyciI6ICJub3Qgb3BlbiJ9LCA0MDkpCiAgICAgICAgICAgICAgICBHVUVTU0VTLmFwcGVuZChnKQogICAgICAgICAgICAgICAgR1VFU1NFU1s6XSA9IEdVRVNTRVNbLTUwMDpdCiAgICAgICAgICAgICAgICBncyA9IEdVRVNTRVNbOl0KICAgICAgICAgICAgbm90aWZ5KHsia2luZCI6ICJndWVzcyIsICJjb2RlIjogY29kZSwgImd1ZXNzZXMiOiBnc30pCiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBUcnVlLCAiY291bnQiOiBsZW4oZ3MpfSkKICAgICAgICBpZiB1LnBhdGggPT0gIi9hcGkvc2hhcmUvc3RvcCI6CiAgICAgICAgICAgIHdpdGggTE9DSzoKICAgICAgICAgICAgICAgIGlmIFNUQVRFWyJjb2RlIl0gPT0gY29kZToKICAgICAgICAgICAgICAgICAgICBTVEFURVsiY29kZSJdID0gIiIKICAgICAgICAgICAgICAgICAgICBTVEFURVsic25hcCJdID0gTm9uZQogICAgICAgICAgICAgICAgICAgIEdVRVNTRVNbOl0gPSBbXQogICAgICAgICAgICAgICAgZm9yIF8sIHEgaW4gU1VCUzoKICAgICAgICAgICAgICAgICAgICB0cnk6CiAgICAgICAgICAgICAgICAgICAgICAgIHEucHV0X25vd2FpdCgiIikgICMg6K6pIFNTRSDlrqLmiLfnq6/lhbPpl60v6YeN6L+e77yM5oSf55+l5YWx5Lqr57uT5p2fCiAgICAgICAgICAgICAgICAgICAgZXhjZXB0IEV4Y2VwdGlvbjoKICAgICAgICAgICAgICAgICAgICAgICAgcGFzcwogICAgICAgICAgICByZXR1cm4gc2VsZi5fanNvbih7Im9rIjogVHJ1ZX0pCiAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJlcnIiOiAibm90IGZvdW5kIn0sIDQwNCkKCgpkZWYgbWFpbigpOgogICAgc3J2ID0gTm9uZQogICAgZm9yIHAgaW4gcmFuZ2UoODc2NSwgODc3Nik6CiAgICAgICAgdHJ5OgogICAgICAgICAgICBzcnYgPSBUaHJlYWRpbmdIVFRQU2VydmVyKCgiMC4wLjAuMCIsIHApLCBIYW5kbGVyKQogICAgICAgICAgICBicmVhawogICAgICAgIGV4Y2VwdCBPU0Vycm9yOgogICAgICAgICAgICBjb250aW51ZQogICAgaWYgc3J2IGlzIE5vbmU6CiAgICAgICAgcHJpbnQoIjg3NjV+ODc3NSDnq6/lj6PlnYfooqvljaDnlKjvvIzml6Dms5XlkK/liqjlsYDln5/nvZHmnI3liqHjgIIiKQogICAgICAgIHJldHVybgogICAgc3J2LmRhZW1vbl90aHJlYWRzID0gVHJ1ZQogICAgcG9ydCA9IHNydi5zZXJ2ZXJfcG9ydAogICAgaXBzID0gbGFuX2lwcygpCiAgICBwcmludCgiPSIgKiA1OCkKICAgIHByaW50KCLotZvkuovmqKHmi5/lmaggwrcg5bGA5Z+f572R5YWx5Lqr5pyN5Yqh5bey5ZCv5YqoIikKICAgIHByaW50KCLmnKzmnLrorr/pl67vvJpodHRwOi8vMTI3LjAuMC4xOiVkLyIgJSBwb3J0KQogICAgZm9yIGlwIGluIGlwczoKICAgICAgICBwcmludCgi5bGA5Z+f572R6K6/6Zeu77yaaHR0cDovLyVzOiVkLyIgJSAoaXAsIHBvcnQpKQogICAgcHJpbnQoIue9kemhteerr+eCueOAjPCfk6Eg5YWx5Lqr44CN4oaSIOmAieOAjOS7heWxgOWfn+e9keOAjeKGkiDnlJ/miJAgNiDkvY3lhbHkuqvnoIEiKQogICAgcHJpbnQoIummluasoei/kOihjOWmguW8ueWHuiBXaW5kb3dzIOmYsueBq+WimeaPkOekuu+8jOivt+WLvumAieOAjOWFgeiuuOiuv+mXruOAjSjkuJPnlKjnvZHnu5wpIikKICAgIHByaW50KCLlhbPpl63mraTn", "qpflj6PljbPlgZzmraLlhbHkuqvmnI3liqHjgILmjIkgQ3RybCtDIOmAgOWHuuOAgiIpCiAgICBwcmludCgiPSIgKiA1OCkKICAgIHRyeToKICAgICAgICBzcnYuc2VydmVfZm9yZXZlcigpCiAgICBleGNlcHQgS2V5Ym9hcmRJbnRlcnJ1cHQ6CiAgICAgICAgcGFzcwogICAgZmluYWxseToKICAgICAgICBzcnYuc2VydmVyX2Nsb3NlKCkKCgppZiBfX25hbWVfXyA9PSAiX19tYWluX18iOgogICAgbWFpbigpCg=="];

  function batText() {
    var lines = ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"',
      'echo 正在准备赛事模拟器局域网共享服务...'];
    PY_B64.forEach(function (c, i) { lines.push('echo ' + c + (i ? '>>' : '>') + '_share_b64.txt'); });
    lines.push('powershell -NoProfile -ExecutionPolicy Bypass -Command "' +
      '$b=Get-Content -Raw _share_b64.txt; ' +
      '[IO.File]::WriteAllText(\'share_server.py\',[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)),[Text.Encoding]::UTF8)"');
    lines.push('del _share_b64.txt >nul 2>nul');
    lines.push('set "PY=python"');
    lines.push('where python >nul 2>nul || set "PY=py -3"');
    lines.push('"%PY%" share_server.py');
    lines.push('pause');
    return lines.join('\r\n') + '\r\n';
  }

  /* 极简 ZIP（store 模式，无压缩；UTF-8 文件名） */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function u16(n) { return [n & 255, (n >>> 8) & 255]; }
  function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  function cat() {
    var out = [];
    for (var i = 0; i < arguments.length; i++) {
      var a = arguments[i];
      for (var j = 0; j < a.length; j++) out.push(a[j]);
    }
    return new Uint8Array(out);
  }
  function zipOf(files) {
    var locals = [], centrals = [], off = 0;
    files.forEach(function (f) {
      var name = new TextEncoder().encode(f.name);
      var data = typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data;
      var crc = crc32(data);
      locals.push(cat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), name, data));
      centrals.push(cat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0),
        u32(0), u32(off), name));
      off += 30 + name.length + data.length;
    });
    var cd = cat.apply(null, centrals);
    var eocd = cat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(cd.length), u32(off), u16(0));
    return new Blob([cat.apply(null, locals), cd, eocd], { type: 'application/zip' });
  }
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
  }
  var ASSETS = ['index.html', 'css/style.css', 'js/util.js', 'js/store.js', 'js/formats.js',
    'js/stage.js', 'js/ui.js', 'js/share.js', 'js/share_launcher.js', 'js/app.js'];
  function downloadPackage() {
    if (typeof fetch !== 'function') {
      saveBlob(new Blob([batText()], { type: 'text/plain;charset=utf-8' }), '赛事模拟器-局域网启动器.bat');
      return Promise.resolve('bat');
    }
    return Promise.all(ASSETS.map(function (p) {
      return fetch(p).then(function (r) { if (!r.ok) throw new Error(p); return r.text(); });
    })).then(function (texts) {
      var files = ASSETS.map(function (p, i) { return { name: p, data: texts[i] }; });
      files.push({ name: '启动局域网共享.bat', data: batText() });
      saveBlob(zipOf(files), '赛事模拟器-局域网启动包.zip');
      return 'zip';
    }).catch(function () {
      saveBlob(new Blob([batText()], { type: 'text/plain;charset=utf-8' }), '赛事模拟器-局域网启动器.bat');
      return 'bat';
    });
  }
  return { batText: batText, zipOf: zipOf, downloadPackage: downloadPackage, ASSETS: ASSETS };
})();
