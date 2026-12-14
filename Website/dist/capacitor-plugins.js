(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __esm = (fn, res, err) => function __init() {
    if (err) throw err[0];
    try {
      return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
    } catch (e) {
      throw err = [e], e;
    }
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // node_modules/@capacitor/core/dist/index.js
  var ExceptionCode, CapacitorException, getPlatformId, createCapacitor, initCapacitorGlobal, Capacitor, registerPlugin, WebPlugin, encode, decode, CapacitorCookiesPluginWeb, CapacitorCookies, readBlobAsBase64, normalizeHttpHeaders, buildUrlParams, buildRequestInit, CapacitorHttpPluginWeb, CapacitorHttp, SystemBarsStyle, SystemBarType, SystemBarsPluginWeb, SystemBars;
  var init_dist = __esm({
    "node_modules/@capacitor/core/dist/index.js"() {
      (function(ExceptionCode2) {
        ExceptionCode2["Unimplemented"] = "UNIMPLEMENTED";
        ExceptionCode2["Unavailable"] = "UNAVAILABLE";
      })(ExceptionCode || (ExceptionCode = {}));
      CapacitorException = class extends Error {
        constructor(message, code, data) {
          super(message);
          this.message = message;
          this.code = code;
          this.data = data;
        }
      };
      getPlatformId = (win) => {
        var _a, _b;
        if (win === null || win === void 0 ? void 0 : win.androidBridge) {
          return "android";
        } else if ((_b = (_a = win === null || win === void 0 ? void 0 : win.webkit) === null || _a === void 0 ? void 0 : _a.messageHandlers) === null || _b === void 0 ? void 0 : _b.bridge) {
          return "ios";
        } else {
          return "web";
        }
      };
      createCapacitor = (win) => {
        const capCustomPlatform = win.CapacitorCustomPlatform || null;
        const cap = win.Capacitor || {};
        const Plugins = cap.Plugins = cap.Plugins || {};
        const getPlatform = () => {
          return capCustomPlatform !== null ? capCustomPlatform.name : getPlatformId(win);
        };
        const isNativePlatform = () => getPlatform() !== "web";
        const isPluginAvailable = (pluginName) => {
          const plugin = registeredPlugins.get(pluginName);
          if (plugin === null || plugin === void 0 ? void 0 : plugin.platforms.has(getPlatform())) {
            return true;
          }
          if (getPluginHeader(pluginName)) {
            return true;
          }
          return false;
        };
        const getPluginHeader = (pluginName) => {
          var _a;
          return (_a = cap.PluginHeaders) === null || _a === void 0 ? void 0 : _a.find((h) => h.name === pluginName);
        };
        const handleError = (err) => win.console.error(err);
        const registeredPlugins = /* @__PURE__ */ new Map();
        const registerPlugin2 = (pluginName, jsImplementations = {}) => {
          const registeredPlugin = registeredPlugins.get(pluginName);
          if (registeredPlugin) {
            console.warn(`Capacitor plugin "${pluginName}" already registered. Cannot register plugins twice.`);
            return registeredPlugin.proxy;
          }
          const platform = getPlatform();
          const pluginHeader = getPluginHeader(pluginName);
          let jsImplementation;
          const loadPluginImplementation = async () => {
            if (!jsImplementation && platform in jsImplementations) {
              jsImplementation = typeof jsImplementations[platform] === "function" ? jsImplementation = await jsImplementations[platform]() : jsImplementation = jsImplementations[platform];
            } else if (capCustomPlatform !== null && !jsImplementation && "web" in jsImplementations) {
              jsImplementation = typeof jsImplementations["web"] === "function" ? jsImplementation = await jsImplementations["web"]() : jsImplementation = jsImplementations["web"];
            }
            return jsImplementation;
          };
          const createPluginMethod = (impl, prop) => {
            var _a, _b;
            if (pluginHeader) {
              const methodHeader = pluginHeader === null || pluginHeader === void 0 ? void 0 : pluginHeader.methods.find((m) => prop === m.name);
              if (methodHeader) {
                if (methodHeader.rtype === "promise") {
                  return (options) => cap.nativePromise(pluginName, prop.toString(), options);
                } else {
                  return (options, callback) => cap.nativeCallback(pluginName, prop.toString(), options, callback);
                }
              } else if (impl) {
                return (_a = impl[prop]) === null || _a === void 0 ? void 0 : _a.bind(impl);
              }
            } else if (impl) {
              return (_b = impl[prop]) === null || _b === void 0 ? void 0 : _b.bind(impl);
            } else {
              throw new CapacitorException(`"${pluginName}" plugin is not implemented on ${platform}`, ExceptionCode.Unimplemented);
            }
          };
          const createPluginMethodWrapper = (prop) => {
            let remove;
            const wrapper = (...args) => {
              const p = loadPluginImplementation().then((impl) => {
                const fn = createPluginMethod(impl, prop);
                if (fn) {
                  const p2 = fn(...args);
                  remove = p2 === null || p2 === void 0 ? void 0 : p2.remove;
                  return p2;
                } else {
                  throw new CapacitorException(`"${pluginName}.${prop}()" is not implemented on ${platform}`, ExceptionCode.Unimplemented);
                }
              });
              if (prop === "addListener") {
                p.remove = async () => remove();
              }
              return p;
            };
            wrapper.toString = () => `${prop.toString()}() { [capacitor code] }`;
            Object.defineProperty(wrapper, "name", {
              value: prop,
              writable: false,
              configurable: false
            });
            return wrapper;
          };
          const addListener = createPluginMethodWrapper("addListener");
          const removeListener = createPluginMethodWrapper("removeListener");
          const addListenerNative = (eventName, callback) => {
            const call = addListener({ eventName }, callback).then((callbackId) => callbackId);
            const remove = async () => {
              const callbackId = await call;
              await removeListener({
                eventName,
                callbackId
              });
            };
            const p = new Promise((resolve) => call.then(() => resolve({ remove })));
            p.remove = async () => {
              console.warn(`Using addListener() without 'await' is deprecated.`);
              await remove();
            };
            return p;
          };
          const proxy = new Proxy({}, {
            get(_, prop) {
              switch (prop) {
                // https://github.com/facebook/react/issues/20030
                case "$$typeof":
                  return void 0;
                case "toJSON":
                  return () => ({});
                case "addListener":
                  return pluginHeader ? addListenerNative : addListener;
                case "removeListener":
                  return removeListener;
                default:
                  return createPluginMethodWrapper(prop);
              }
            }
          });
          Plugins[pluginName] = proxy;
          registeredPlugins.set(pluginName, {
            name: pluginName,
            proxy,
            platforms: /* @__PURE__ */ new Set([...Object.keys(jsImplementations), ...pluginHeader ? [platform] : []])
          });
          return proxy;
        };
        if (!cap.convertFileSrc) {
          cap.convertFileSrc = (filePath) => filePath;
        }
        cap.getPlatform = getPlatform;
        cap.handleError = handleError;
        cap.isNativePlatform = isNativePlatform;
        cap.isPluginAvailable = isPluginAvailable;
        cap.registerPlugin = registerPlugin2;
        cap.Exception = CapacitorException;
        cap.DEBUG = !!cap.DEBUG;
        cap.isLoggingEnabled = !!cap.isLoggingEnabled;
        return cap;
      };
      initCapacitorGlobal = (win) => win.Capacitor = createCapacitor(win);
      Capacitor = /* @__PURE__ */ initCapacitorGlobal(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {});
      registerPlugin = Capacitor.registerPlugin;
      WebPlugin = class {
        constructor() {
          this.listeners = {};
          this.retainedEventArguments = {};
          this.windowListeners = {};
        }
        addListener(eventName, listenerFunc) {
          let firstListener = false;
          const listeners = this.listeners[eventName];
          if (!listeners) {
            this.listeners[eventName] = [];
            firstListener = true;
          }
          this.listeners[eventName].push(listenerFunc);
          const windowListener = this.windowListeners[eventName];
          if (windowListener && !windowListener.registered) {
            this.addWindowListener(windowListener);
          }
          if (firstListener) {
            this.sendRetainedArgumentsForEvent(eventName);
          }
          const remove = async () => this.removeListener(eventName, listenerFunc);
          const p = Promise.resolve({ remove });
          return p;
        }
        async removeAllListeners() {
          this.listeners = {};
          for (const listener in this.windowListeners) {
            this.removeWindowListener(this.windowListeners[listener]);
          }
          this.windowListeners = {};
        }
        notifyListeners(eventName, data, retainUntilConsumed) {
          const listeners = this.listeners[eventName];
          if (!listeners) {
            if (retainUntilConsumed) {
              let args = this.retainedEventArguments[eventName];
              if (!args) {
                args = [];
              }
              args.push(data);
              this.retainedEventArguments[eventName] = args;
            }
            return;
          }
          listeners.forEach((listener) => listener(data));
        }
        hasListeners(eventName) {
          var _a;
          return !!((_a = this.listeners[eventName]) === null || _a === void 0 ? void 0 : _a.length);
        }
        registerWindowListener(windowEventName, pluginEventName) {
          this.windowListeners[pluginEventName] = {
            registered: false,
            windowEventName,
            pluginEventName,
            handler: (event) => {
              this.notifyListeners(pluginEventName, event);
            }
          };
        }
        unimplemented(msg = "not implemented") {
          return new Capacitor.Exception(msg, ExceptionCode.Unimplemented);
        }
        unavailable(msg = "not available") {
          return new Capacitor.Exception(msg, ExceptionCode.Unavailable);
        }
        async removeListener(eventName, listenerFunc) {
          const listeners = this.listeners[eventName];
          if (!listeners) {
            return;
          }
          const index = listeners.indexOf(listenerFunc);
          if (index !== -1) {
            this.listeners[eventName].splice(index, 1);
          }
          if (!this.listeners[eventName].length) {
            this.removeWindowListener(this.windowListeners[eventName]);
          }
        }
        addWindowListener(handle) {
          window.addEventListener(handle.windowEventName, handle.handler);
          handle.registered = true;
        }
        removeWindowListener(handle) {
          if (!handle) {
            return;
          }
          window.removeEventListener(handle.windowEventName, handle.handler);
          handle.registered = false;
        }
        sendRetainedArgumentsForEvent(eventName) {
          const args = this.retainedEventArguments[eventName];
          if (!args) {
            return;
          }
          delete this.retainedEventArguments[eventName];
          args.forEach((arg) => {
            this.notifyListeners(eventName, arg);
          });
        }
      };
      encode = (str) => encodeURIComponent(str).replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent).replace(/[()]/g, escape);
      decode = (str) => str.replace(/(%[\dA-F]{2})+/gi, decodeURIComponent);
      CapacitorCookiesPluginWeb = class extends WebPlugin {
        async getCookies() {
          const cookies = document.cookie;
          const cookieMap = {};
          cookies.split(";").forEach((cookie) => {
            if (cookie.length <= 0)
              return;
            let [key, value] = cookie.replace(/=/, "CAP_COOKIE").split("CAP_COOKIE");
            key = decode(key).trim();
            value = decode(value).trim();
            cookieMap[key] = value;
          });
          return cookieMap;
        }
        async setCookie(options) {
          try {
            const encodedKey = encode(options.key);
            const encodedValue = encode(options.value);
            const expires = options.expires ? `; expires=${options.expires.replace("expires=", "")}` : "";
            const path = (options.path || "/").replace("path=", "");
            const domain = options.url != null && options.url.length > 0 ? `domain=${options.url}` : "";
            document.cookie = `${encodedKey}=${encodedValue || ""}${expires}; path=${path}; ${domain};`;
          } catch (error) {
            return Promise.reject(error);
          }
        }
        async deleteCookie(options) {
          try {
            document.cookie = `${options.key}=; Max-Age=0`;
          } catch (error) {
            return Promise.reject(error);
          }
        }
        async clearCookies() {
          try {
            const cookies = document.cookie.split(";") || [];
            for (const cookie of cookies) {
              document.cookie = cookie.replace(/^ +/, "").replace(/=.*/, `=;expires=${(/* @__PURE__ */ new Date()).toUTCString()};path=/`);
            }
          } catch (error) {
            return Promise.reject(error);
          }
        }
        async clearAllCookies() {
          try {
            await this.clearCookies();
          } catch (error) {
            return Promise.reject(error);
          }
        }
      };
      CapacitorCookies = registerPlugin("CapacitorCookies", {
        web: () => new CapacitorCookiesPluginWeb()
      });
      readBlobAsBase64 = async (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const base64String = reader.result;
          resolve(base64String.indexOf(",") >= 0 ? base64String.split(",")[1] : base64String);
        };
        reader.onerror = (error) => reject(error);
        reader.readAsDataURL(blob);
      });
      normalizeHttpHeaders = (headers = {}) => {
        const originalKeys = Object.keys(headers);
        const loweredKeys = Object.keys(headers).map((k) => k.toLocaleLowerCase());
        const normalized = loweredKeys.reduce((acc, key, index) => {
          acc[key] = headers[originalKeys[index]];
          return acc;
        }, {});
        return normalized;
      };
      buildUrlParams = (params, shouldEncode = true) => {
        if (!params)
          return null;
        const output = Object.entries(params).reduce((accumulator, entry) => {
          const [key, value] = entry;
          let encodedValue;
          let item;
          if (Array.isArray(value)) {
            item = "";
            value.forEach((str) => {
              encodedValue = shouldEncode ? encodeURIComponent(str) : str;
              item += `${key}=${encodedValue}&`;
            });
            item.slice(0, -1);
          } else {
            encodedValue = shouldEncode ? encodeURIComponent(value) : value;
            item = `${key}=${encodedValue}`;
          }
          return `${accumulator}&${item}`;
        }, "");
        return output.substr(1);
      };
      buildRequestInit = (options, extra = {}) => {
        const output = Object.assign({ method: options.method || "GET", headers: options.headers }, extra);
        const headers = normalizeHttpHeaders(options.headers);
        const type = headers["content-type"] || "";
        if (typeof options.data === "string") {
          output.body = options.data;
        } else if (type.includes("application/x-www-form-urlencoded")) {
          const params = new URLSearchParams();
          for (const [key, value] of Object.entries(options.data || {})) {
            params.set(key, value);
          }
          output.body = params.toString();
        } else if (type.includes("multipart/form-data") || options.data instanceof FormData) {
          const form = new FormData();
          if (options.data instanceof FormData) {
            options.data.forEach((value, key) => {
              form.append(key, value);
            });
          } else {
            for (const key of Object.keys(options.data)) {
              form.append(key, options.data[key]);
            }
          }
          output.body = form;
          const headers2 = new Headers(output.headers);
          headers2.delete("content-type");
          output.headers = headers2;
        } else if (type.includes("application/json") || typeof options.data === "object") {
          output.body = JSON.stringify(options.data);
        }
        return output;
      };
      CapacitorHttpPluginWeb = class extends WebPlugin {
        /**
         * Perform an Http request given a set of options
         * @param options Options to build the HTTP request
         */
        async request(options) {
          const requestInit = buildRequestInit(options, options.webFetchExtra);
          const urlParams = buildUrlParams(options.params, options.shouldEncodeUrlParams);
          const url = urlParams ? `${options.url}?${urlParams}` : options.url;
          const response = await fetch(url, requestInit);
          const contentType = response.headers.get("content-type") || "";
          let { responseType = "text" } = response.ok ? options : {};
          if (contentType.includes("application/json")) {
            responseType = "json";
          }
          let data;
          let blob;
          switch (responseType) {
            case "arraybuffer":
            case "blob":
              blob = await response.blob();
              data = await readBlobAsBase64(blob);
              break;
            case "json":
              data = await response.json();
              break;
            case "document":
            case "text":
            default:
              data = await response.text();
          }
          const headers = {};
          response.headers.forEach((value, key) => {
            headers[key] = value;
          });
          return {
            data,
            headers,
            status: response.status,
            url: response.url
          };
        }
        /**
         * Perform an Http GET request given a set of options
         * @param options Options to build the HTTP request
         */
        async get(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "GET" }));
        }
        /**
         * Perform an Http POST request given a set of options
         * @param options Options to build the HTTP request
         */
        async post(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "POST" }));
        }
        /**
         * Perform an Http PUT request given a set of options
         * @param options Options to build the HTTP request
         */
        async put(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "PUT" }));
        }
        /**
         * Perform an Http PATCH request given a set of options
         * @param options Options to build the HTTP request
         */
        async patch(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "PATCH" }));
        }
        /**
         * Perform an Http DELETE request given a set of options
         * @param options Options to build the HTTP request
         */
        async delete(options) {
          return this.request(Object.assign(Object.assign({}, options), { method: "DELETE" }));
        }
      };
      CapacitorHttp = registerPlugin("CapacitorHttp", {
        web: () => new CapacitorHttpPluginWeb()
      });
      (function(SystemBarsStyle2) {
        SystemBarsStyle2["Dark"] = "DARK";
        SystemBarsStyle2["Light"] = "LIGHT";
        SystemBarsStyle2["Default"] = "DEFAULT";
      })(SystemBarsStyle || (SystemBarsStyle = {}));
      (function(SystemBarType2) {
        SystemBarType2["StatusBar"] = "StatusBar";
        SystemBarType2["NavigationBar"] = "NavigationBar";
      })(SystemBarType || (SystemBarType = {}));
      SystemBarsPluginWeb = class extends WebPlugin {
        async setStyle() {
          this.unavailable("not available for web");
        }
        async setAnimation() {
          this.unavailable("not available for web");
        }
        async show() {
          this.unavailable("not available for web");
        }
        async hide() {
          this.unavailable("not available for web");
        }
      };
      SystemBars = registerPlugin("SystemBars", {
        web: () => new SystemBarsPluginWeb()
      });
    }
  });

  // node_modules/@capacitor/local-notifications/dist/esm/web.js
  var web_exports = {};
  __export(web_exports, {
    LocalNotificationsWeb: () => LocalNotificationsWeb
  });
  var LocalNotificationsWeb;
  var init_web = __esm({
    "node_modules/@capacitor/local-notifications/dist/esm/web.js"() {
      init_dist();
      LocalNotificationsWeb = class extends WebPlugin {
        constructor() {
          super(...arguments);
          this.pending = [];
          this.deliveredNotifications = [];
          this.hasNotificationSupport = () => {
            if (!("Notification" in window) || !Notification.requestPermission) {
              return false;
            }
            if (Notification.permission !== "granted") {
              try {
                new Notification("");
              } catch (e) {
                if (e instanceof Error && e.name === "TypeError") {
                  return false;
                }
              }
            }
            return true;
          };
        }
        async getDeliveredNotifications() {
          const deliveredSchemas = [];
          for (const notification of this.deliveredNotifications) {
            const deliveredSchema = {
              title: notification.title,
              id: parseInt(notification.tag),
              body: notification.body
            };
            deliveredSchemas.push(deliveredSchema);
          }
          return {
            notifications: deliveredSchemas
          };
        }
        async removeDeliveredNotifications(delivered) {
          for (const toRemove of delivered.notifications) {
            const found = this.deliveredNotifications.find((n) => n.tag === String(toRemove.id));
            found === null || found === void 0 ? void 0 : found.close();
            this.deliveredNotifications = this.deliveredNotifications.filter(() => !found);
          }
        }
        async removeDeliveredNotificationsById(options) {
          for (const id of options.ids) {
            const found = this.deliveredNotifications.find((n) => n.tag === String(id));
            found === null || found === void 0 ? void 0 : found.close();
            this.deliveredNotifications = this.deliveredNotifications.filter((n) => n !== found);
          }
        }
        async removeAllDeliveredNotifications() {
          for (const notification of this.deliveredNotifications) {
            notification.close();
          }
          this.deliveredNotifications = [];
        }
        async getByIds(options) {
          const ids = options.ids.map((id) => String(id));
          const scheduled = this.pending.filter((n) => ids.includes(String(n.id)));
          const delivered = this.deliveredNotifications.filter((n) => ids.includes(n.tag)).map((n) => this.deliveredToSchema(n));
          return { notifications: [...scheduled, ...delivered] };
        }
        async getAll(options) {
          const scheduled = [...this.pending];
          const delivered = this.deliveredNotifications.map((n) => this.deliveredToSchema(n));
          if ((options === null || options === void 0 ? void 0 : options.state) === "SCHEDULED") {
            return { notifications: scheduled };
          }
          if ((options === null || options === void 0 ? void 0 : options.state) === "TRIGGERED") {
            return { notifications: delivered };
          }
          return { notifications: [...scheduled, ...delivered] };
        }
        deliveredToSchema(notification) {
          return {
            title: notification.title,
            id: parseInt(notification.tag),
            body: notification.body
          };
        }
        async createChannel() {
          throw this.unimplemented("Not implemented on web.");
        }
        async deleteChannel() {
          throw this.unimplemented("Not implemented on web.");
        }
        async listChannels() {
          throw this.unimplemented("Not implemented on web.");
        }
        async schedule(options) {
          if (!this.hasNotificationSupport()) {
            throw this.unavailable("Notifications not supported in this browser.");
          }
          for (const notification of options.notifications) {
            this.sendNotification(notification);
          }
          return {
            notifications: options.notifications.map((notification) => ({
              id: notification.id
            }))
          };
        }
        async update(options) {
          if (!this.hasNotificationSupport()) {
            throw this.unavailable("Notifications not supported in this browser.");
          }
          const updated = [];
          for (const notification of options.notifications) {
            const index = this.pending.findIndex((n) => n.id === notification.id);
            if (index === -1) {
              continue;
            }
            this.pending.splice(index, 1);
            this.sendNotification(notification);
            updated.push(notification);
          }
          return {
            notifications: updated.map((notification) => ({ id: notification.id }))
          };
        }
        async getPending() {
          return {
            notifications: this.pending
          };
        }
        async cancelAll() {
          this.pending = [];
        }
        async registerActionTypes() {
          throw this.unimplemented("Not implemented on web.");
        }
        async cancel(pending) {
          this.pending = this.pending.filter((notification) => !pending.notifications.find((n) => n.id === notification.id));
        }
        async areEnabled() {
          const { display } = await this.checkPermissions();
          return {
            value: display === "granted"
          };
        }
        async changeExactNotificationSetting() {
          throw this.unimplemented("Not implemented on web.");
        }
        async checkExactNotificationSetting() {
          throw this.unimplemented("Not implemented on web.");
        }
        async requestPermissions() {
          if (!this.hasNotificationSupport()) {
            throw this.unavailable("Notifications not supported in this browser.");
          }
          const display = this.transformNotificationPermission(await Notification.requestPermission());
          return { display };
        }
        async checkPermissions() {
          if (!this.hasNotificationSupport()) {
            throw this.unavailable("Notifications not supported in this browser.");
          }
          const display = this.transformNotificationPermission(Notification.permission);
          return { display };
        }
        transformNotificationPermission(permission) {
          switch (permission) {
            case "granted":
              return "granted";
            case "denied":
              return "denied";
            default:
              return "prompt";
          }
        }
        sendPending() {
          var _a;
          const toRemove = [];
          const now = (/* @__PURE__ */ new Date()).getTime();
          for (const notification of this.pending) {
            if (((_a = notification.schedule) === null || _a === void 0 ? void 0 : _a.at) && notification.schedule.at.getTime() <= now) {
              this.buildNotification(notification);
              toRemove.push(notification);
            }
          }
          this.pending = this.pending.filter((notification) => !toRemove.find((n) => n === notification));
        }
        sendNotification(notification) {
          var _a;
          if ((_a = notification.schedule) === null || _a === void 0 ? void 0 : _a.at) {
            const diff = notification.schedule.at.getTime() - (/* @__PURE__ */ new Date()).getTime();
            this.pending.push(notification);
            setTimeout(() => {
              this.sendPending();
            }, diff);
            return;
          }
          this.buildNotification(notification);
        }
        buildNotification(notification) {
          const localNotification = new Notification(notification.title, {
            body: notification.body,
            tag: String(notification.id)
          });
          localNotification.addEventListener("click", this.onClick.bind(this, notification), false);
          localNotification.addEventListener("show", this.onShow.bind(this, notification), false);
          localNotification.addEventListener("close", () => {
            this.deliveredNotifications = this.deliveredNotifications.filter(() => !this);
          }, false);
          this.deliveredNotifications.push(localNotification);
          return localNotification;
        }
        onClick(notification) {
          const data = {
            actionId: "tap",
            notification
          };
          this.notifyListeners("localNotificationActionPerformed", data);
        }
        onShow(notification) {
          this.notifyListeners("localNotificationReceived", notification);
        }
      };
    }
  });

  // node_modules/@capacitor-firebase/authentication/dist/esm/definitions.js
  var Persistence, ProviderId;
  var init_definitions = __esm({
    "node_modules/@capacitor-firebase/authentication/dist/esm/definitions.js"() {
      (function(Persistence2) {
        Persistence2["IndexedDbLocal"] = "INDEXED_DB_LOCAL";
        Persistence2["InMemory"] = "IN_MEMORY";
        Persistence2["BrowserLocal"] = "BROWSER_LOCAL";
        Persistence2["BrowserSession"] = "BROWSER_SESSION";
      })(Persistence || (Persistence = {}));
      (function(ProviderId2) {
        ProviderId2["APPLE"] = "apple.com";
        ProviderId2["FACEBOOK"] = "facebook.com";
        ProviderId2["GAME_CENTER"] = "gc.apple.com";
        ProviderId2["GITHUB"] = "github.com";
        ProviderId2["GOOGLE"] = "google.com";
        ProviderId2["MICROSOFT"] = "microsoft.com";
        ProviderId2["PLAY_GAMES"] = "playgames.google.com";
        ProviderId2["TWITTER"] = "twitter.com";
        ProviderId2["YAHOO"] = "yahoo.com";
        ProviderId2["PASSWORD"] = "password";
        ProviderId2["PHONE"] = "phone";
      })(ProviderId || (ProviderId = {}));
    }
  });

  // node_modules/@capacitor-firebase/authentication/dist/esm/web.js
  var web_exports2 = {};
  __export(web_exports2, {
    FirebaseAuthenticationWeb: () => FirebaseAuthenticationWeb
  });
  var import_app, import_auth, FirebaseAuthenticationWeb;
  var init_web2 = __esm({
    "node_modules/@capacitor-firebase/authentication/dist/esm/web.js"() {
      init_dist();
      import_app = __require("firebase/app");
      import_auth = __require("firebase/auth");
      init_definitions();
      FirebaseAuthenticationWeb = class _FirebaseAuthenticationWeb extends WebPlugin {
        constructor() {
          super();
          this.lastConfirmationResult = /* @__PURE__ */ new Map();
          const auth = (0, import_auth.getAuth)();
          auth.onAuthStateChanged((user) => this.handleAuthStateChange(user));
          auth.onIdTokenChanged((user) => void this.handleIdTokenChange(user));
        }
        async applyActionCode(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          return (0, import_auth.applyActionCode)(auth, options.oobCode);
        }
        async createUserWithEmailAndPassword(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await (0, import_auth.createUserWithEmailAndPassword)(auth, options.email, options.password);
          return this.createSignInResult(userCredential, null);
        }
        async confirmPasswordReset(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          return (0, import_auth.confirmPasswordReset)(auth, options.oobCode, options.newPassword);
        }
        async confirmVerificationCode(options) {
          const { verificationCode, verificationId } = options;
          if (!verificationId) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_VERIFICATION_ID_MISSING);
          }
          if (!verificationCode) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_VERIFICATION_CODE_MISSING);
          }
          const confirmationResult = this.lastConfirmationResult.get(verificationId);
          if (!confirmationResult) {
            const credential = import_auth.PhoneAuthProvider.credential(verificationId, verificationCode);
            const userCredential2 = await (0, import_auth.signInWithCredential)((0, import_auth.getAuth)(), credential);
            return this.createSignInResult(userCredential2, null);
          }
          const userCredential = await confirmationResult.confirm(verificationCode);
          return this.createSignInResult(userCredential, null);
        }
        async deleteUser(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.deleteUser)(currentUser);
        }
        async fetchSignInMethodsForEmail(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const signInMethods = await (0, import_auth.fetchSignInMethodsForEmail)(auth, options.email);
          return {
            signInMethods
          };
        }
        async getPendingAuthResult() {
          throw this.unimplemented("Not implemented on web.");
        }
        async getCurrentUser(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userResult = this.createUserResult(auth.currentUser);
          const result = {
            user: userResult
          };
          return result;
        }
        async getIdToken(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          if (!auth.currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          const idToken = await auth.currentUser.getIdToken(options === null || options === void 0 ? void 0 : options.forceRefresh);
          const result = {
            token: idToken || ""
          };
          return result;
        }
        async getIdTokenResult(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          if (!auth.currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          const idTokenResult = await auth.currentUser.getIdTokenResult(options === null || options === void 0 ? void 0 : options.forceRefresh);
          const result = Object.assign(Object.assign({}, idTokenResult), { authTime: Date.parse(idTokenResult.authTime), expirationTime: Date.parse(idTokenResult.expirationTime), issuedAtTime: Date.parse(idTokenResult.issuedAtTime) });
          return result;
        }
        async getRedirectResult() {
          const auth = (0, import_auth.getAuth)();
          const userCredential = await (0, import_auth.getRedirectResult)(auth);
          const authCredential = userCredential ? import_auth.OAuthProvider.credentialFromResult(userCredential) : null;
          return this.createSignInResult(userCredential, authCredential);
        }
        async getTenantId(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          return {
            tenantId: auth.tenantId
          };
        }
        async isSignInWithEmailLink(options) {
          const auth = (0, import_auth.getAuth)();
          return {
            isSignInWithEmailLink: (0, import_auth.isSignInWithEmailLink)(auth, options.emailLink)
          };
        }
        async linkWithApple(options) {
          const provider = new import_auth.OAuthProvider(ProviderId.APPLE);
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithEmailAndPassword(options) {
          const authCredential = import_auth.EmailAuthProvider.credential(options.email, options.password);
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await this.linkCurrentUserWithCredential(auth, authCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithEmailLink(options) {
          const authCredential = import_auth.EmailAuthProvider.credentialWithLink(options.email, options.emailLink);
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await this.linkCurrentUserWithCredential(auth, authCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithFacebook(options) {
          const provider = new import_auth.FacebookAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.FacebookAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithGameCenter() {
          throw this.unimplemented("Not implemented on web.");
        }
        async linkWithGithub(options) {
          const provider = new import_auth.GithubAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.GithubAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithGoogle(options) {
          const provider = new import_auth.GoogleAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.GoogleAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithMicrosoft(options) {
          const provider = new import_auth.OAuthProvider(ProviderId.MICROSOFT);
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithOpenIdConnect(options) {
          const provider = new import_auth.OAuthProvider(options.providerId);
          this.applySignInOptions(options, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithPhoneNumber(options) {
          const auth = (0, import_auth.getAuth)();
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          if (!options.phoneNumber) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_PHONE_NUMBER_MISSING);
          }
          if (!options.recaptchaVerifier || !(options.recaptchaVerifier instanceof import_auth.RecaptchaVerifier)) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_RECAPTCHA_VERIFIER_MISSING);
          }
          try {
            const confirmationResult = await (0, import_auth.linkWithPhoneNumber)(currentUser, options.phoneNumber, options.recaptchaVerifier);
            const { verificationId } = confirmationResult;
            this.lastConfirmationResult.set(verificationId, confirmationResult);
            const event = {
              verificationId
            };
            this.notifyListeners(_FirebaseAuthenticationWeb.PHONE_CODE_SENT_EVENT, event);
          } catch (error) {
            const event = {
              message: this.getErrorMessage(error),
              code: this.getErrorCode(error)
            };
            this.notifyListeners(_FirebaseAuthenticationWeb.PHONE_VERIFICATION_FAILED_EVENT, event);
          }
        }
        async linkWithPlayGames() {
          throw this.unimplemented("Not implemented on web.");
        }
        async linkWithTwitter(options) {
          const provider = new import_auth.TwitterAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.TwitterAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async linkWithYahoo(options) {
          const provider = new import_auth.OAuthProvider(ProviderId.YAHOO);
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.linkCurrentUserWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async reload(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.reload)(currentUser);
        }
        async revokeAccessToken(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          return (0, import_auth.revokeAccessToken)(auth, options.token);
        }
        async sendEmailVerification(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.sendEmailVerification)(currentUser, options === null || options === void 0 ? void 0 : options.actionCodeSettings);
        }
        async sendPasswordResetEmail(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          return (0, import_auth.sendPasswordResetEmail)(auth, options.email, options.actionCodeSettings);
        }
        async sendSignInLinkToEmail(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          return (0, import_auth.sendSignInLinkToEmail)(auth, options.email, options.actionCodeSettings);
        }
        async setLanguageCode(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          auth.languageCode = options.languageCode;
        }
        async setPersistence(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          switch (options.persistence) {
            case Persistence.BrowserLocal:
              await (0, import_auth.setPersistence)(auth, import_auth.browserLocalPersistence);
              break;
            case Persistence.BrowserSession:
              await (0, import_auth.setPersistence)(auth, import_auth.browserSessionPersistence);
              break;
            case Persistence.IndexedDbLocal:
              await (0, import_auth.setPersistence)(auth, import_auth.indexedDBLocalPersistence);
              break;
            case Persistence.InMemory:
              await (0, import_auth.setPersistence)(auth, import_auth.inMemoryPersistence);
              break;
          }
        }
        async setTenantId(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          auth.tenantId = options.tenantId;
        }
        async signInAnonymously(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await (0, import_auth.signInAnonymously)(auth);
          return this.createSignInResult(userCredential, null);
        }
        async signInWithApple(options) {
          const provider = new import_auth.OAuthProvider(ProviderId.APPLE);
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithCustomToken(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await (0, import_auth.signInWithCustomToken)(auth, options.token);
          return this.createSignInResult(userCredential, null);
        }
        async signInWithEmailAndPassword(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await (0, import_auth.signInWithEmailAndPassword)(auth, options.email, options.password);
          return this.createSignInResult(userCredential, null);
        }
        async signInWithEmailLink(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const userCredential = await (0, import_auth.signInWithEmailLink)(auth, options.email, options.emailLink);
          return this.createSignInResult(userCredential, null);
        }
        async signInWithFacebook(options) {
          const provider = new import_auth.FacebookAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.FacebookAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithGithub(options) {
          const provider = new import_auth.GithubAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.GithubAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithGoogle(options) {
          const provider = new import_auth.GoogleAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.GoogleAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithMicrosoft(options) {
          const provider = new import_auth.OAuthProvider(ProviderId.MICROSOFT);
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithOpenIdConnect(options) {
          const provider = new import_auth.OAuthProvider(options.providerId);
          this.applySignInOptions(options, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithPhoneNumber(options) {
          if (!options.phoneNumber) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_PHONE_NUMBER_MISSING);
          }
          if (!options.recaptchaVerifier || !(options.recaptchaVerifier instanceof import_auth.RecaptchaVerifier)) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_RECAPTCHA_VERIFIER_MISSING);
          }
          const auth = (0, import_auth.getAuth)();
          try {
            const confirmationResult = await (0, import_auth.signInWithPhoneNumber)(auth, options.phoneNumber, options.recaptchaVerifier);
            const { verificationId } = confirmationResult;
            this.lastConfirmationResult.set(verificationId, confirmationResult);
            const event = {
              verificationId
            };
            this.notifyListeners(_FirebaseAuthenticationWeb.PHONE_CODE_SENT_EVENT, event);
          } catch (error) {
            const event = {
              message: this.getErrorMessage(error),
              code: this.getErrorCode(error)
            };
            this.notifyListeners(_FirebaseAuthenticationWeb.PHONE_VERIFICATION_FAILED_EVENT, event);
          }
        }
        async signInWithPlayGames() {
          throw this.unimplemented("Not implemented on web.");
        }
        async signInWithGameCenter() {
          throw this.unimplemented("Not implemented on web.");
        }
        async signInWithTwitter(options) {
          const provider = new import_auth.TwitterAuthProvider();
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.TwitterAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signInWithYahoo(options) {
          const provider = new import_auth.OAuthProvider(ProviderId.YAHOO);
          this.applySignInOptions(options || {}, provider);
          const userCredential = await this.signInWithPopupOrRedirect(provider, options === null || options === void 0 ? void 0 : options.mode);
          const authCredential = import_auth.OAuthProvider.credentialFromResult(userCredential);
          return this.createSignInResult(userCredential, authCredential);
        }
        async signOut(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          await auth.signOut();
        }
        async unlink(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          if (!auth.currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          const user = await (0, import_auth.unlink)(auth.currentUser, options.providerId);
          const userResult = this.createUserResult(user);
          const result = {
            user: userResult
          };
          return result;
        }
        async updateEmail(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.updateEmail)(currentUser, options.newEmail);
        }
        async updatePassword(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.updatePassword)(currentUser, options.newPassword);
        }
        async updateProfile(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.updateProfile)(currentUser, {
            displayName: options.displayName,
            photoURL: options.photoUrl
          });
        }
        async useAppLanguage(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          auth.useDeviceLanguage();
        }
        async useEmulator(options) {
          const auth = (0, import_auth.getAuth)((0, import_app.getApp)(options === null || options === void 0 ? void 0 : options.appName));
          const port = options.port || 9099;
          const scheme = options.scheme || "http";
          const connectOptions = options.disableWarnings === void 0 ? void 0 : { disableWarnings: options.disableWarnings };
          if (options.host.includes("://")) {
            (0, import_auth.connectAuthEmulator)(auth, `${options.host}:${port}`, connectOptions);
          } else {
            (0, import_auth.connectAuthEmulator)(auth, `${scheme}://${options.host}:${port}`, connectOptions);
          }
        }
        async verifyBeforeUpdateEmail(options) {
          const auth = await this.getAuthInstance(options === null || options === void 0 ? void 0 : options.appName);
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.verifyBeforeUpdateEmail)(currentUser, options === null || options === void 0 ? void 0 : options.newEmail, options === null || options === void 0 ? void 0 : options.actionCodeSettings);
        }
        handleAuthStateChange(user) {
          const userResult = this.createUserResult(user);
          const change = {
            user: userResult
          };
          this.notifyListeners(_FirebaseAuthenticationWeb.AUTH_STATE_CHANGE_EVENT, change, true);
        }
        async handleIdTokenChange(user) {
          if (!user) {
            return;
          }
          const idToken = await user.getIdToken(false);
          const result = {
            token: idToken
          };
          this.notifyListeners(_FirebaseAuthenticationWeb.ID_TOKEN_CHANGE_EVENT, result, true);
        }
        applySignInOptions(options, provider) {
          if (options.customParameters) {
            const customParameters = {};
            options.customParameters.map((parameter) => {
              customParameters[parameter.key] = parameter.value;
            });
            provider.setCustomParameters(customParameters);
          }
          if (options.scopes) {
            for (const scope of options.scopes) {
              provider.addScope(scope);
            }
          }
        }
        signInWithPopupOrRedirect(provider, mode) {
          const auth = (0, import_auth.getAuth)();
          if (mode === "redirect") {
            return (0, import_auth.signInWithRedirect)(auth, provider);
          } else {
            return (0, import_auth.signInWithPopup)(auth, provider);
          }
        }
        linkCurrentUserWithPopupOrRedirect(provider, mode) {
          const auth = (0, import_auth.getAuth)();
          if (!auth.currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          if (mode === "redirect") {
            return (0, import_auth.linkWithRedirect)(auth.currentUser, provider);
          } else {
            return (0, import_auth.linkWithPopup)(auth.currentUser, provider);
          }
        }
        linkCurrentUserWithCredential(auth, credential) {
          if (!auth.currentUser) {
            throw new Error(_FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN);
          }
          return (0, import_auth.linkWithCredential)(auth.currentUser, credential);
        }
        requestAppTrackingTransparencyPermission() {
          throw this.unimplemented("Not implemented on web.");
        }
        checkAppTrackingTransparencyPermission() {
          throw this.unimplemented("Not implemented on web.");
        }
        createSignInResult(userCredential, authCredential) {
          const userResult = this.createUserResult((userCredential === null || userCredential === void 0 ? void 0 : userCredential.user) || null);
          const credentialResult = this.createCredentialResult(authCredential);
          const additionalUserInfoResult = this.createAdditionalUserInfoResult(userCredential);
          const result = {
            user: userResult,
            credential: credentialResult,
            additionalUserInfo: additionalUserInfoResult
          };
          return result;
        }
        createCredentialResult(credential) {
          if (!credential) {
            return null;
          }
          const result = {
            providerId: credential.providerId
          };
          if (credential instanceof import_auth.OAuthCredential) {
            result.accessToken = credential.accessToken;
            result.idToken = credential.idToken;
            result.secret = credential.secret;
          }
          return result;
        }
        createUserResult(user) {
          if (!user) {
            return null;
          }
          const result = {
            displayName: user.displayName,
            email: user.email,
            emailVerified: user.emailVerified,
            isAnonymous: user.isAnonymous,
            metadata: this.createUserMetadataResult(user.metadata),
            phoneNumber: user.phoneNumber,
            photoUrl: user.photoURL,
            providerData: this.createUserProviderDataResult(user.providerData),
            providerId: user.providerId,
            tenantId: user.tenantId,
            uid: user.uid
          };
          return result;
        }
        createUserMetadataResult(metadata) {
          const result = {};
          if (metadata.creationTime) {
            result.creationTime = Date.parse(metadata.creationTime);
          }
          if (metadata.lastSignInTime) {
            result.lastSignInTime = Date.parse(metadata.lastSignInTime);
          }
          return result;
        }
        createUserProviderDataResult(providerData) {
          return providerData.map((data) => ({
            displayName: data.displayName,
            email: data.email,
            phoneNumber: data.phoneNumber,
            photoUrl: data.photoURL,
            providerId: data.providerId,
            uid: data.uid
          }));
        }
        createAdditionalUserInfoResult(credential) {
          if (!credential) {
            return null;
          }
          const additionalUserInfo = (0, import_auth.getAdditionalUserInfo)(credential);
          if (!additionalUserInfo) {
            return null;
          }
          const { isNewUser, profile, providerId, username } = additionalUserInfo;
          const result = {
            isNewUser
          };
          if (providerId !== null) {
            result.providerId = providerId;
          }
          if (profile !== null) {
            result.profile = profile;
          }
          if (username !== null && username !== void 0) {
            result.username = username;
          }
          return result;
        }
        async getAuthInstance(appName) {
          const auth = (0, import_auth.getAuth)((0, import_app.getApp)(appName));
          if (appName) {
            await auth.authStateReady();
          }
          return auth;
        }
        getErrorCode(error) {
          if (error instanceof Object && "code" in error && typeof error["code"] === "string") {
            return error["code"];
          }
          return void 0;
        }
        getErrorMessage(error) {
          if (error instanceof Object && "message" in error && typeof error["message"] === "string") {
            return error["message"];
          }
          return JSON.stringify(error);
        }
      };
      FirebaseAuthenticationWeb.AUTH_STATE_CHANGE_EVENT = "authStateChange";
      FirebaseAuthenticationWeb.ID_TOKEN_CHANGE_EVENT = "idTokenChange";
      FirebaseAuthenticationWeb.PHONE_CODE_SENT_EVENT = "phoneCodeSent";
      FirebaseAuthenticationWeb.PHONE_VERIFICATION_FAILED_EVENT = "phoneVerificationFailed";
      FirebaseAuthenticationWeb.ERROR_NO_USER_SIGNED_IN = "No user is signed in.";
      FirebaseAuthenticationWeb.ERROR_PHONE_NUMBER_MISSING = "phoneNumber must be provided.";
      FirebaseAuthenticationWeb.ERROR_RECAPTCHA_VERIFIER_MISSING = "recaptchaVerifier must be provided and must be an instance of RecaptchaVerifier.";
      FirebaseAuthenticationWeb.ERROR_VERIFICATION_CODE_MISSING = "verificationCode must be provided.";
      FirebaseAuthenticationWeb.ERROR_VERIFICATION_ID_MISSING = "verificationId must be provided.";
    }
  });

  // node_modules/@capacitor/local-notifications/dist/esm/index.js
  init_dist();

  // node_modules/@capacitor/local-notifications/dist/esm/definitions.js
  var Weekday;
  (function(Weekday2) {
    Weekday2[Weekday2["Sunday"] = 1] = "Sunday";
    Weekday2[Weekday2["Monday"] = 2] = "Monday";
    Weekday2[Weekday2["Tuesday"] = 3] = "Tuesday";
    Weekday2[Weekday2["Wednesday"] = 4] = "Wednesday";
    Weekday2[Weekday2["Thursday"] = 5] = "Thursday";
    Weekday2[Weekday2["Friday"] = 6] = "Friday";
    Weekday2[Weekday2["Saturday"] = 7] = "Saturday";
  })(Weekday || (Weekday = {}));

  // node_modules/@capacitor/local-notifications/dist/esm/index.js
  var LocalNotifications = registerPlugin("LocalNotifications", {
    web: () => Promise.resolve().then(() => (init_web(), web_exports)).then((m) => new m.LocalNotificationsWeb())
  });

  // node_modules/@capacitor-firebase/authentication/dist/esm/index.js
  init_dist();
  init_definitions();
  var FirebaseAuthentication = registerPlugin("FirebaseAuthentication", {
    web: () => Promise.resolve().then(() => (init_web2(), web_exports2)).then((m) => new m.FirebaseAuthenticationWeb())
  });

  // ../android-app/capacitor-plugins.js
  window.ClassworkNativePlugins = { LocalNotifications, FirebaseAuthentication };
})();
/*! Bundled license information:

@capacitor/core/dist/index.js:
  (*! Capacitor: https://capacitorjs.com/ - MIT License *)
*/
