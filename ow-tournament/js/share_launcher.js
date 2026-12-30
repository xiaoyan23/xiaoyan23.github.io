/* 赛事模拟器 · 局域网启动包生成器（由 tools/share_server.py 生成，勿手改 PY_B64）
 * 任何用户从网页下载 zip → 解压 → 双击 bat，即可在本机开局域网共享，同网络设备均可观看。 */
var ShareLauncher = (function () {
  'use strict';
  var PY_B64 = ["IyAtKi0gY29kaW5nOiB1dGYtOCAtKi0KIiIi6LWb5LqL5qih5ouf5ZmoIMK3IOWxgOWfn+e9keWPquivu+WFseS6q+acjeWKoe+8iOS7heacrOacui/lkIwgV2ktRmnvvIzkuI3lj5HluIPliLDnur/kuIrvvIkKCuWPjOWHu+mhueebruagueebruW9leeahOOAjOWQr+WKqOWxgOWfn+e9keWFseS6qy5iYXTjgI3lkK/liqjjgIIK5o+Q5L6b6Z2Z5oCB6aG16Z2iICsgL2FwaS9zaGFyZSDlj6ror7vlv6vnhacgKyBTU0Ug5a6e5pe25o6o6YCB77yb6KeC5LyX6aG16Z2i5omT5byAID9zaGFyZT025L2N56CBIOWNs+i/m+WFpeWPquivu+aooeW8j+OAggoiIiIKaW1wb3J0IGpzb24KaW1wb3J0IG9zCmltcG9ydCBxdWV1ZQppbXBvcnQgc29ja2V0CmltcG9ydCBzeXMKaW1wb3J0IHRocmVhZGluZwppbXBvcnQgdGltZQpmcm9tIGh0dHAuc2VydmVyIGltcG9ydCBCYXNlSFRUUFJlcXVlc3RIYW5kbGVyLCBUaHJlYWRpbmdIVFRQU2VydmVyCmZyb20gdXJsbGliLnBhcnNlIGltcG9ydCB1cmxwYXJzZSwgcGFyc2VfcXMsIHVucXVvdGUKClJPT1QgPSBvcy5wYXRoLmRpcm5hbWUob3MucGF0aC5kaXJuYW1lKG9zLnBhdGguYWJzcGF0aChfX2ZpbGVfXykpKQpQT1JUID0gMCAgIyDnlLEgbWFpbigpIOiHquWKqOmAieaLqeWPr+eUqOerr+WPo++8iDg3NjV+ODc3Ne+8iQpTVEFURSA9IHsiY29kZSI6ICIiLCAic25hcCI6IE5vbmUsICJ0cyI6IDB9ClNVQlMgPSBbXSAgICAgICAgICAjIFsoY29kZSwgcXVldWUuUXVldWUpXQpMT0NLID0gdGhyZWFkaW5nLkxvY2soKQoKTUlNRSA9IHsKICAgICIuaHRtbCI6ICJ0ZXh0L2h0bWw7IGNoYXJzZXQ9dXRmLTgiLCAiLmpzIjogImFwcGxpY2F0aW9uL2phdmFzY3JpcHQ7IGNoYXJzZXQ9dXRmLTgiLAogICAgIi5jc3MiOiAidGV4dC9jc3M7IGNoYXJzZXQ9dXRmLTgiLCAiLmpzb24iOiAiYXBwbGljYXRpb24vanNvbjsgY2hhcnNldD11dGYtOCIsCiAgICAiLnBuZyI6ICJpbWFnZS9wbmciLCAiLmpwZyI6ICJpbWFnZS9qcGVnIiwgIi5qcGVnIjogImltYWdlL2pwZWciLAogICAgIi5zdmciOiAiaW1hZ2Uvc3ZnK3htbCIsICIuaWNvIjogImltYWdlL3gtaWNvbiIsICIud29mZjIiOiAiZm9udC93b2ZmMiIsCiAgICAiLnR4dCI6ICJ0ZXh0L3BsYWluOyBjaGFyc2V0PXV0Zi04IiwKfQoKCmRlZiBsYW5faXBzKCk6CiAgICBpcHMgPSBbXQogICAgdHJ5OgogICAgICAgIHMgPSBzb2NrZXQuc29ja2V0KHNvY2tldC5BRl9JTkVULCBzb2NrZXQuU09DS19ER1JBTSkKICAgICAgICBzLmNvbm5lY3QoKCI4LjguOC44IiwgODApKQogICAgICAgIGlwcy5hcHBlbmQocy5nZXRzb2NrbmFtZSgpWzBdKQogICAgICAgIHMuY2xvc2UoKQogICAgZXhjZXB0IEV4Y2VwdGlvbjoKICAgICAgICBwYXNzCiAgICB0cnk6CiAgICAgICAgZm9yIGluZm8gaW4gc29ja2V0LmdldGFkZHJpbmZvKHNvY2tldC5nZXRob3N0bmFtZSgpLCBOb25lLCBzb2NrZXQuQUZfSU5FVCk6CiAgICAgICAgICAgIGlwID0gaW5mb1s0XVswXQogICAgICAgICAgICBpZiBpcCBub3QgaW4gaXBzIGFuZCBub3QgaXAuc3RhcnRzd2l0aCgiMTI3LiIpOgogICAgICAgICAgICAgICAgaXBzLmFwcGVuZChpcCkKICAgIGV4Y2VwdCBFeGNlcHRpb246CiAgICAgICAgcGFzcwogICAgcmV0dXJuIGlwcyBvciBbIjEyNy4wLjAuMSJdCgoKZGVmIG5vdGlmeShzbmFwKToKICAgIHJhdyA9IGpzb24uZHVtcHMoc25hcCwgZW5zdXJlX2FzY2lpPUZhbHNlKQogICAgd2l0aCBMT0NLOgogICAgICAgIGZvciBjb2RlLCBxIGluIFNVQlNbOl06CiAgICAgICAgICAgIGlmIG5vdCBjb2RlIG9yIGNvZGUgPT0gc25hcC5nZXQoImNvZGUiKToKICAgICAgICAgICAgICAgIHRyeToKICAgICAgICAgICAgICAgICAgICBxLnB1dF9ub3dhaXQocmF3KQogICAgICAgICAgICAgICAgZXhjZXB0IEV4Y2VwdGlvbjoKICAgICAgICAgICAgICAgICAgICBwYXNzCgoKY2xhc3MgSGFuZGxlcihCYXNlSFRUUFJlcXVlc3RIYW5kbGVyKToKICAgIHByb3RvY29sX3ZlcnNpb24gPSAiSFRUUC8xLjEiCgogICAgZGVmIGxvZ19tZXNzYWdlKHNlbGYsIGZtdCwgKmFyZ3MpOgogICAgICAgIGlmICIvYXBpLyIgaW4gc2VsZi5wYXRoOgogICAgICAgICAgICBzeXMuc3RkZXJyLndyaXRlKCJbc2hhcmVdICIgKyAoZm10ICUgYXJncykgKyAiXG4iKQoKICAgIGRlZiBfY29ycyhzZWxmKToKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4iLCAiKiIpCiAgICAgICAgc2VsZi5zZW5kX2hlYWRlcigi", "QWNjZXNzLUNvbnRyb2wtQWxsb3ctTWV0aG9kcyIsICJHRVQsIFBPU1QsIE9QVElPTlMiKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkFjY2Vzcy1Db250cm9sLUFsbG93LUhlYWRlcnMiLCAiQ29udGVudC1UeXBlIikKCiAgICBkZWYgX2pzb24oc2VsZiwgb2JqLCBjb2RlPTIwMCk6CiAgICAgICAgYm9keSA9IGpzb24uZHVtcHMob2JqLCBlbnN1cmVfYXNjaWk9RmFsc2UpLmVuY29kZSgidXRmLTgiKQogICAgICAgIHNlbGYuc2VuZF9yZXNwb25zZShjb2RlKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtVHlwZSIsICJhcHBsaWNhdGlvbi9qc29uOyBjaGFyc2V0PXV0Zi04IikKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb250ZW50LUxlbmd0aCIsIHN0cihsZW4oYm9keSkpKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNhY2hlLUNvbnRyb2wiLCAibm8tc3RvcmUiKQogICAgICAgIHNlbGYuX2NvcnMoKQogICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQogICAgICAgIHNlbGYud2ZpbGUud3JpdGUoYm9keSkKCiAgICBkZWYgX2JvZHkoc2VsZik6CiAgICAgICAgbiA9IGludChzZWxmLmhlYWRlcnMuZ2V0KCJDb250ZW50LUxlbmd0aCIpIG9yIDApCiAgICAgICAgaWYgbiA8PSAwIG9yIG4gPiA4ICogMTAyNCAqIDEwMjQ6CiAgICAgICAgICAgIHJldHVybiB7fQogICAgICAgIHRyeToKICAgICAgICAgICAgcmV0dXJuIGpzb24ubG9hZHMoc2VsZi5yZmlsZS5yZWFkKG4pLmRlY29kZSgidXRmLTgiKSkKICAgICAgICBleGNlcHQgRXhjZXB0aW9uOgogICAgICAgICAgICByZXR1cm4ge30KCiAgICBkZWYgZG9fT1BUSU9OUyhzZWxmKToKICAgICAgICBzZWxmLnNlbmRfcmVzcG9uc2UoMjA0KQogICAgICAgIHNlbGYuX2NvcnMoKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtTGVuZ3RoIiwgIjAiKQogICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQoKICAgIGRlZiBkb19HRVQoc2VsZik6CiAgICAgICAgdSA9IHVybHBhcnNlKHNlbGYucGF0aCkKICAgICAgICBwYXRoID0gdS5wYXRoCiAgICAgICAgcXMgPSBwYXJzZV9xcyh1LnF1ZXJ5KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvcGluZyI6CiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBUcnVlLCAicG9ydCI6IHNlbGYuc2VydmVyLnNlcnZlcl9wb3J0LCAibGFuSXBzIjogbGFuX2lwcygpLCAic2hhcmluZyI6IGJvb2woU1RBVEVbImNvZGUiXSl9KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvc2hhcmUiOgogICAgICAgICAgICBjb2RlID0gKHFzLmdldCgiY29kZSIpIG9yIFsiIl0pWzBdCiAgICAgICAgICAgIHdpdGggTE9DSzoKICAgICAgICAgICAgICAgIHNuYXAgPSBTVEFURVsic25hcCJdIGlmIChTVEFURVsiY29kZSJdIGFuZCAobm90IGNvZGUgb3IgY29kZSA9PSBTVEFURVsiY29kZSJdKSkgZWxzZSBOb25lCiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsib2siOiBib29sKHNuYXApLCAic25hcCI6IHNuYXB9KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvc2hhcmUvc3RyZWFtIjoKICAgICAgICAgICAgY29kZSA9IChxcy5nZXQoImNvZGUiKSBvciBbIiJdKVswXQogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBzbmFwID0gU1RBVEVbInNuYXAiXSBpZiAoU1RBVEVbImNvZGUiXSBhbmQgKG5vdCBjb2RlIG9yIGNvZGUgPT0gU1RBVEVbImNvZGUiXSkpIGVsc2UgTm9uZQogICAgICAgICAgICBxID0gcXVldWUuUXVldWUoKQogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBTVUJTLmFwcGVuZCgoY29kZSwgcSkpCiAgICAgICAgICAgIHNlbGYuc2VuZF9yZXNwb25zZSgyMDApCiAgICAgICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtVHlwZSIsICJ0ZXh0L2V2ZW50LXN0cmVhbTsgY2hhcnNldD11dGYtOCIpCiAgICAgICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNhY2hlLUNvbnRyb2wiLCAibm8tY2FjaGUiKQogICAgICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb25uZWN0aW9uIiwgImtlZXAtYWxpdmUiKQogICAgICAgICAgICBzZWxmLl9jb3JzKCkKICAgICAgICAgICAgc2VsZi5lbmRfaGVhZGVycygpCiAgICAgICAgICAgIHRyeToKICAgICAgICAgICAgICAgIGlmIHNuYXA6CiAgICAgICAgICAgICAgICAgICAgc2VsZi53ZmlsZS53cml0ZSgoImRhdGE6ICIgKyBqc29uLmR1bXBzKHNuYXAsIGVuc3VyZV9hc2NpaT1GYWxzZSkgKyAiXG5cbiIpLmVuY29kZSgidXRmLTgiKSkK", "ICAgICAgICAgICAgICAgICAgICBzZWxmLndmaWxlLmZsdXNoKCkKICAgICAgICAgICAgICAgIHdoaWxlIFRydWU6CiAgICAgICAgICAgICAgICAgICAgdHJ5OgogICAgICAgICAgICAgICAgICAgICAgICBkYXRhID0gcS5nZXQodGltZW91dD0xNSkKICAgICAgICAgICAgICAgICAgICAgICAgc2VsZi53ZmlsZS53cml0ZSgoImRhdGE6ICIgKyBkYXRhICsgIlxuXG4iKS5lbmNvZGUoInV0Zi04IikpCiAgICAgICAgICAgICAgICAgICAgZXhjZXB0IHF1ZXVlLkVtcHR5OgogICAgICAgICAgICAgICAgICAgICAgICBzZWxmLndmaWxlLndyaXRlKGIiOiBwaW5nXG5cbiIpCiAgICAgICAgICAgICAgICAgICAgc2VsZi53ZmlsZS5mbHVzaCgpCiAgICAgICAgICAgIGV4Y2VwdCBFeGNlcHRpb246CiAgICAgICAgICAgICAgICBwYXNzCiAgICAgICAgICAgIGZpbmFsbHk6CiAgICAgICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICAgICAgdHJ5OgogICAgICAgICAgICAgICAgICAgICAgICBTVUJTLnJlbW92ZSgoY29kZSwgcSkpCiAgICAgICAgICAgICAgICAgICAgZXhjZXB0IFZhbHVlRXJyb3I6CiAgICAgICAgICAgICAgICAgICAgICAgIHBhc3MKICAgICAgICAgICAgcmV0dXJuCgogICAgICAgIHJlbCA9IHVucXVvdGUocGF0aCkubHN0cmlwKCIvIikgb3IgImluZGV4Lmh0bWwiCiAgICAgICAgZnVsbCA9IG9zLnBhdGgucmVhbHBhdGgob3MucGF0aC5qb2luKFJPT1QsIHJlbCkpCiAgICAgICAgdHJ5OgogICAgICAgICAgICBpZiBvcy5wYXRoLmNvbW1vbnBhdGgoW1JPT1QsIGZ1bGxdKSAhPSBST09UOgogICAgICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJlcnIiOiAiZm9yYmlkZGVuIn0sIDQwMykKICAgICAgICBleGNlcHQgVmFsdWVFcnJvcjoKICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJlcnIiOiAiZm9yYmlkZGVuIn0sIDQwMykKICAgICAgICBpZiBub3Qgb3MucGF0aC5pc2ZpbGUoZnVsbCk6CiAgICAgICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsiZXJyIjogIm5vdCBmb3VuZCJ9LCA0MDQpCiAgICAgICAgZXh0ID0gb3MucGF0aC5zcGxpdGV4dChmdWxsKVsxXS5sb3dlcigpCiAgICAgICAgZGF0YSA9IG9wZW4oZnVsbCwgInJiIikucmVhZCgpCiAgICAgICAgc2VsZi5zZW5kX3Jlc3BvbnNlKDIwMCkKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb250ZW50LVR5cGUiLCBNSU1FLmdldChleHQsICJhcHBsaWNhdGlvbi9vY3RldC1zdHJlYW0iKSkKICAgICAgICBzZWxmLnNlbmRfaGVhZGVyKCJDb250ZW50LUxlbmd0aCIsIHN0cihsZW4oZGF0YSkpKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNhY2hlLUNvbnRyb2wiLCAibm8tY2FjaGUiKQogICAgICAgIHNlbGYuX2NvcnMoKQogICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQogICAgICAgIHNlbGYud2ZpbGUud3JpdGUoZGF0YSkKCiAgICBkZWYgZG9fUE9TVChzZWxmKToKICAgICAgICB1ID0gdXJscGFyc2Uoc2VsZi5wYXRoKQogICAgICAgIGJvZHkgPSBzZWxmLl9ib2R5KCkKICAgICAgICBjb2RlID0gc3RyKGJvZHkuZ2V0KCJjb2RlIikgb3IgIiIpCiAgICAgICAgaWYgdS5wYXRoID09ICIvYXBpL3NoYXJlL29wZW4iOgogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBTVEFURVsiY29kZSJdID0gY29kZQogICAgICAgICAgICAgICAgU1RBVEVbInNuYXAiXSA9IE5vbmUKICAgICAgICAgICAgICAgIFNUQVRFWyJ0cyJdID0gdGltZS50aW1lKCkKICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJvayI6IFRydWUsICJjb2RlIjogY29kZX0pCiAgICAgICAgaWYgdS5wYXRoID09ICIvYXBpL3NoYXJlL3B1c2giOgogICAgICAgICAgICBzbmFwID0gYm9keS5nZXQoInNuYXAiKQogICAgICAgICAgICBpZiBub3QgaXNpbnN0YW5jZShzbmFwLCBkaWN0KSBvciBub3Qgc25hcC5nZXQoImRiIik6CiAgICAgICAgICAgICAgICByZXR1cm4gc2VsZi5fanNvbih7Im9rIjogRmFsc2UsICJlcnIiOiAiYmFkIHNuYXAifSwgNDAwKQogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBpZiBTVEFURVsiY29kZSJdICE9IGNvZGU6CiAgICAgICAgICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJvayI6IEZhbHNlLCAiZXJyIjogIm5vdCBvcGVuIn0sIDQwOSkKICAgICAgICAgICAgICAgIFNUQVRFWyJzbmFwIl0gPSBzbmFwCiAgICAgICAgICAgICAgICBTVEFURVsidHMiXSA9IHRpbWUudGltZSgpCiAgICAgICAgICAgIG5v", "dGlmeShzbmFwKQogICAgICAgICAgICByZXR1cm4gc2VsZi5fanNvbih7Im9rIjogVHJ1ZX0pCiAgICAgICAgaWYgdS5wYXRoID09ICIvYXBpL3NoYXJlL3N0b3AiOgogICAgICAgICAgICB3aXRoIExPQ0s6CiAgICAgICAgICAgICAgICBpZiBTVEFURVsiY29kZSJdID09IGNvZGU6CiAgICAgICAgICAgICAgICAgICAgU1RBVEVbImNvZGUiXSA9ICIiCiAgICAgICAgICAgICAgICAgICAgU1RBVEVbInNuYXAiXSA9IE5vbmUKICAgICAgICAgICAgICAgIGZvciBfLCBxIGluIFNVQlM6CiAgICAgICAgICAgICAgICAgICAgdHJ5OgogICAgICAgICAgICAgICAgICAgICAgICBxLnB1dF9ub3dhaXQoIiIpICAjIOiuqSBTU0Ug5a6i5oi356uv5YWz6ZetL+mHjei/nu+8jOaEn+efpeWFseS6q+e7k+adnwogICAgICAgICAgICAgICAgICAgIGV4Y2VwdCBFeGNlcHRpb246CiAgICAgICAgICAgICAgICAgICAgICAgIHBhc3MKICAgICAgICAgICAgcmV0dXJuIHNlbGYuX2pzb24oeyJvayI6IFRydWV9KQogICAgICAgIHJldHVybiBzZWxmLl9qc29uKHsiZXJyIjogIm5vdCBmb3VuZCJ9LCA0MDQpCgoKZGVmIG1haW4oKToKICAgIHNydiA9IE5vbmUKICAgIGZvciBwIGluIHJhbmdlKDg3NjUsIDg3NzYpOgogICAgICAgIHRyeToKICAgICAgICAgICAgc3J2ID0gVGhyZWFkaW5nSFRUUFNlcnZlcigoIjAuMC4wLjAiLCBwKSwgSGFuZGxlcikKICAgICAgICAgICAgYnJlYWsKICAgICAgICBleGNlcHQgT1NFcnJvcjoKICAgICAgICAgICAgY29udGludWUKICAgIGlmIHNydiBpcyBOb25lOgogICAgICAgIHByaW50KCI4NzY1fjg3NzUg56uv5Y+j5Z2H6KKr5Y2g55So77yM5peg5rOV5ZCv5Yqo5bGA5Z+f572R5pyN5Yqh44CCIikKICAgICAgICByZXR1cm4KICAgIHNydi5kYWVtb25fdGhyZWFkcyA9IFRydWUKICAgIHBvcnQgPSBzcnYuc2VydmVyX3BvcnQKICAgIGlwcyA9IGxhbl9pcHMoKQogICAgcHJpbnQoIj0iICogNTgpCiAgICBwcmludCgi6LWb5LqL5qih5ouf5ZmoIMK3IOWxgOWfn+e9keWFseS6q+acjeWKoeW3suWQr+WKqCIpCiAgICBwcmludCgi5pys5py66K6/6Zeu77yaaHR0cDovLzEyNy4wLjAuMTolZC8iICUgcG9ydCkKICAgIGZvciBpcCBpbiBpcHM6CiAgICAgICAgcHJpbnQoIuWxgOWfn+e9keiuv+mXru+8mmh0dHA6Ly8lczolZC8iICUgKGlwLCBwb3J0KSkKICAgIHByaW50KCLnvZHpobXnq6/ngrnjgIzwn5OhIOWFseS6q+OAjeKGkiDpgInjgIzku4XlsYDln5/nvZHjgI3ihpIg55Sf5oiQIDYg5L2N5YWx5Lqr56CBIikKICAgIHByaW50KCLpppbmrKHov5DooYzlpoLlvLnlh7ogV2luZG93cyDpmLLngavlopnmj5DnpLrvvIzor7fli77pgInjgIzlhYHorrjorr/pl67jgI0o5LiT55So572R57ucKSIpCiAgICBwcmludCgi5YWz6Zet5q2k56qX5Y+j5Y2z5YGc5q2i5YWx5Lqr5pyN5Yqh44CC5oyJIEN0cmwrQyDpgIDlh7rjgIIiKQogICAgcHJpbnQoIj0iICogNTgpCiAgICB0cnk6CiAgICAgICAgc3J2LnNlcnZlX2ZvcmV2ZXIoKQogICAgZXhjZXB0IEtleWJvYXJkSW50ZXJydXB0OgogICAgICAgIHBhc3MKICAgIGZpbmFsbHk6CiAgICAgICAgc3J2LnNlcnZlcl9jbG9zZSgpCgoKaWYgX19uYW1lX18gPT0gIl9fbWFpbl9fIjoKICAgIG1haW4oKQo="];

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
