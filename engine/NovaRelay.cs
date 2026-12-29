// ═══════════════════════════════════════════════════════════════════
//  NOVA Relay — TS3AudioBot plugin (runs inside the official engine)
//
//  Responsibilities:
//   • Relay every TeamSpeak chat message ("!commands") to the NOVA panel
//   • Relay song start/stop and bot connection state to the panel
//   • Periodically push the list of listeners in the bot's channel
//   • Disable the engine's built-in chat command handler so that the
//     NOVA panel is the single brain (all replies come from the panel)
//
//  The plugin is loaded and compiled at runtime by TS3AudioBot's
//  plugin system (a single .cs file inside the plugins folder).
//
//  NOVA is MIT licensed. Engine: https://github.com/Splamy/TS3AudioBot
// ═══════════════════════════════════════════════════════════════════

using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using TSLib;
using TSLib.Full;
using TSLib.Messages;
using TS3AudioBot;
using TS3AudioBot.Audio;
using TS3AudioBot.Config;
using TS3AudioBot.Plugins;

namespace NovaRelay
{
	public sealed class NovaRelay : IBotPlugin
	{
		// ── injected by TS3AudioBot (property injection) ──
		public Ts3Client Ts3Client { private get; set; } = null!;
		public TsFullClient Ts3FullClient { private get; set; } = null!;
		public PlayManager PlayManager { private get; set; } = null!;
		public Bot Bot { private get; set; } = null!;
		public ConfBot Conf { private get; set; } = null!;

		private static readonly string BaseUrl =
			"http://127.0.0.1:" + (Environment.GetEnvironmentVariable("NOVA_PANEL_PORT") ?? "3000") + "/api/relay";
		private static readonly string RelayKey = Environment.GetEnvironmentVariable("NOVA_RELAY_KEY") ?? "";

		private Timer? _clientsTimer;
		private bool _disposed;

		public void Initialize()
		{
			Console.WriteLine("[NovaRelay] initializing — panel at " + BaseUrl);
			DisableNativeChatCommands();
			PatchUserAgent();

			Ts3Client.OnMessageReceived += OnMessageReceived;
			Ts3Client.OnBotConnected += OnBotConnected;
			Ts3Client.OnBotDisconnected += OnBotDisconnected;

			PlayManager.AfterResourceStarted += OnSongStart;
			PlayManager.ResourceStopped += OnSongStop;

			_clientsTimer = new Timer(OnClientsTick, null, 4000, 10000);
			Console.WriteLine("[NovaRelay] ready");
		}

		// Some radio CDNs (e.g. radiox.pro) block the "TS3AudioBot" user agent.
		// The engine's default UA is hardcoded, so we swap it at runtime via
		// reflection (no compile-time reference to System.Net.Http needed).
		private void PatchUserAgent()
		{
			try
			{
				Type ww = Type.GetType("TS3AudioBot.Helper.WebWrapper, TS3AudioBot");
				if (ww == null)
				{
					foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
					{
						ww = asm.GetType("TS3AudioBot.Helper.WebWrapper");
						if (ww != null) break;
					}
				}
				if (ww == null) { Console.WriteLine("[NovaRelay] WebWrapper type not found (UA not patched)"); return; }

				var f = ww.GetField("httpClient", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static);
				var hc = f != null ? f.GetValue(null) : null;
				if (hc == null) { Console.WriteLine("[NovaRelay] httpClient not found (UA not patched)"); return; }

				var headers = hc.GetType().GetProperty("DefaultRequestHeaders").GetValue(hc);
				var hType = headers.GetType();
				var flags = System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.InvokeMethod;
				hType.InvokeMember("Clear", flags, null, headers, null);

				var uaProp = hType.GetProperty("UserAgent").GetValue(headers);
				var uaType = uaProp.GetType();
				uaType.InvokeMember("Clear", flags, null, uaProp, null);

				Type pih = Type.GetType("System.Net.Http.Headers.ProductInfoHeaderValue, System.Net.Http");
				if (pih == null)
				{
					foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
					{
						pih = asm.GetType("System.Net.Http.Headers.ProductInfoHeaderValue");
						if (pih != null) break;
					}
				}
				var vlc = Activator.CreateInstance(pih, new object[] { "VLC", "3.0.20" });
				uaType.InvokeMember("Add", flags, null, uaProp, new object[] { vlc });
				Console.WriteLine("[NovaRelay] engine user-agent patched (VLC/3.0.20)");
			}
			catch (Exception ex)
			{
				Console.WriteLine("[NovaRelay] UA patch failed: " + ex.Message);
			}
		}

		// ────────────────────────────────────────────────────────────
		//  Disable the engine's own "!command" processing so the panel
		//  has the final word on every message. Falls back gracefully.
		// ────────────────────────────────────────────────────────────
		private void DisableNativeChatCommands()
		{
			try
			{
				var field = typeof(Ts3Client).GetField("OnMessageReceived",
					System.Reflection.BindingFlags.Public |
					System.Reflection.BindingFlags.NonPublic |
					System.Reflection.BindingFlags.Instance);
				if (field != null && field.GetValue(Ts3Client) is MulticastDelegate d && d.GetInvocationList().Length > 0)
				{
					field.SetValue(Ts3Client, null);
					Console.WriteLine("[NovaRelay] native chat command handler disabled (handlers removed: " + d.GetInvocationList().Length + ")");
				}
				else
				{
					Console.WriteLine("[NovaRelay] no previous OnMessageReceived handlers found (nothing to disable)");
				}
			}
			catch (Exception ex)
			{
				Console.WriteLine("[NovaRelay] could not disable native chat handler: " + ex.Message);
			}
		}

		// ────────────────────────────────────────────────────────────
		//  Chat relay
		// ────────────────────────────────────────────────────────────
		private Task OnMessageReceived(object sender, TextMessage msg)
		{
			try
			{
				if (msg?.Message == null || _disposed) return Task.CompletedTask;
				var text = msg.Message.Trim();
				if (text.Length == 0 || !text.StartsWith("!")) return Task.CompletedTask;

				var payload = "{"
					+ "\"type\":\"chat\""
					+ ",\"msg\":" + JStr(text)
					+ ",\"clid\":" + ToU16(msg.InvokerId.Value)
					+ ",\"uid\":" + JStr(msg.InvokerUid.HasValue ? (msg.InvokerUid.Value.Value ?? "anonymous") : "anonymous")
					+ ",\"name\":" + JStr(msg.InvokerName ?? "user")
					+ ",\"target\":" + JStr(msg.Target == TextMessageTargetMode.Channel ? "channel" : "private")
					+ "}";

				Post("/msg", payload);
			}
			catch (Exception ex)
			{
				Console.WriteLine("[NovaRelay] chat relay error: " + ex.Message);
			}
			return Task.CompletedTask;
		}

		// ────────────────────────────────────────────────────────────
		//  Song + connection state relay
		// ────────────────────────────────────────────────────────────
		private Task OnSongStart(object sender, PlayInfoEventArgs e)
		{
			if (_disposed) return Task.CompletedTask;
			var payload = "{"
				+ "\"type\":\"song_start\""
				+ ",\"title\":" + JStr(e != null && e.ResourceData != null ? e.ResourceData.ResourceTitle : "unknown")
				+ ",\"link\":" + JStr(e != null ? e.SourceLink : "")
				+ "}";
			Post("/song", payload);
			return Task.CompletedTask;
		}

		private Task OnSongStop(object sender, SongEndEventArgs e)
		{
			if (_disposed) return Task.CompletedTask;
			Post("/song", "{\"type\":\"song_stop\"}");
			return Task.CompletedTask;
		}

		private Task OnBotConnected(object sender, EventArgs e)
		{
			if (_disposed) return Task.CompletedTask;
			Post("/botstate", "{\"type\":\"connected\"}");
			return Task.CompletedTask;
		}

		private Task OnBotDisconnected(object sender, DisconnectEventArgs e)
		{
			if (_disposed) return Task.CompletedTask;
			Post("/botstate", "{\"type\":\"disconnected\",\"reason\":" + JStr(e != null ? e.ExitReason.ToString() : "") + "}");
			return Task.CompletedTask;
		}

		// ────────────────────────────────────────────────────────────
		//  Listeners snapshot (clients in the bot's current channel)
		// ────────────────────────────────────────────────────────────
		private void OnClientsTick(object? state)
		{
			if (_disposed) return;
			try
			{
				var book = Ts3FullClient.Book;
				var self = book.Self();
				if (self == null) return;
				var ownChannel = self.Channel;

				var arr = new StringBuilder("[");
				bool first = true;
				foreach (var c in book.Clients.Values)
				{
					if (c == null || c.Channel != ownChannel) continue;
					if (c.Id == self.Id) continue;
					if (!first) arr.Append(',');
					first = false;
					arr.Append("{")
						.Append("\"clid\":").Append(ToU16(c.Id.Value)).Append(',')
						.Append("\"name\":").Append(JStr(c.Name ?? "")).Append(',')
						.Append("\"uid\":").Append(JStr(c.Uid.HasValue ? (c.Uid.Value.Value ?? "") : ""))
						.Append('}');
				}
				arr.Append(']');

				Post("/clients", "{\"type\":\"clients\",\"bot_channel\":" + ToU64(ownChannel.Value)
					+ ",\"self_clid\":" + ToU16(self.Id.Value)
					+ ",\"clients\":" + arr.ToString() + "}");
			}
			catch (Exception ex)
			{
				Console.WriteLine("[NovaRelay] clients snapshot error: " + ex.Message);
			}
		}

		// ────────────────────────────────────────────────────────────
		//  HTTP fire & forget — raw HTTP/1.1 over TcpClient
		//  (System.Net.Http is not loaded inside the engine, so we
		//   only rely on types from TSLib's own dependencies)
		// ────────────────────────────────────────────────────────────
		private static void Post(string path, string json)
		{
			Task.Run(() =>
			{
				try
				{
					var uri = new Uri(BaseUrl + path);
					var body = Encoding.UTF8.GetBytes(json);
					using (var client = new System.Net.Sockets.TcpClient(uri.Host, uri.Port))
					using (var stream = client.GetStream())
					{
						stream.ReadTimeout = 3000;
						stream.WriteTimeout = 3000;
						var head = Encoding.UTF8.GetBytes(
							"POST " + uri.PathAndQuery + " HTTP/1.1\r\n" +
							"Host: " + uri.Authority + "\r\n" +
							"X-Nova-Key: " + RelayKey + "\r\n" +
							"Content-Type: application/json\r\n" +
							"Content-Length: " + body.Length + "\r\n" +
							"Connection: close\r\n" +
							"\r\n");
						stream.Write(head, 0, head.Length);
						stream.Write(body, 0, body.Length);
						stream.Flush();
						var buf = new byte[512];
						try { stream.Read(buf, 0, buf.Length); } catch { }
					}
				}
				catch (Exception)
				{
					// panel briefly unavailable — ignore silently
				}
			});
		}

		// ────────────────────────────────────────────────────────────
		//  Minimal JSON helpers
		// ────────────────────────────────────────────────────────────
		private static string JStr(string? s)
		{
			if (s == null) return "\"\"";
			var sb = new StringBuilder(s.Length + 8);
			sb.Append('"');
			foreach (var ch in s)
			{
				switch (ch)
				{
					case '\\': sb.Append("\\\\"); break;
					case '"': sb.Append("\\\""); break;
					case '\n': sb.Append("\\n"); break;
					case '\r': sb.Append("\\r"); break;
					case '\t': sb.Append("\\t"); break;
					default:
						if (ch < 32) sb.Append("\\u").Append(((int)ch).ToString("x4"));
						else sb.Append(ch);
						break;
				}
			}
			sb.Append('"');
			return sb.ToString();
		}

		private static string ToU16(ushort v) => v.ToString(System.Globalization.CultureInfo.InvariantCulture);
		private static string ToU64(ulong v) => v.ToString(System.Globalization.CultureInfo.InvariantCulture);

		public void Dispose()
		{
			if (_disposed) return;
			_disposed = true;
			try
			{
				Ts3Client.OnMessageReceived -= OnMessageReceived;
				Ts3Client.OnBotConnected -= OnBotConnected;
				Ts3Client.OnBotDisconnected -= OnBotDisconnected;
				PlayManager.AfterResourceStarted -= OnSongStart;
				PlayManager.ResourceStopped -= OnSongStop;
			}
			catch { }
			try { _clientsTimer?.Dispose(); } catch { }
			Console.WriteLine("[NovaRelay] disposed");
		}
	}
}
