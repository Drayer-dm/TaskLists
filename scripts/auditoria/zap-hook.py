# Gancho de ZAP (se ejecuta DENTRO del contenedor de ZAP): añade la cabecera Authorization con un token de
# demostración sin firma (variable ZAP_TOKEN) y acota la duración del escaneo activo. No contiene secretos.
import os


def zap_started(zap, target):
    token = os.environ.get('ZAP_TOKEN', '')
    if token:
        zap.replacer.add_rule(
            description='auth-demo',
            enabled='true',
            matchtype='REQ_HEADER',
            matchregex='false',
            matchstring='Authorization',
            replacement='Bearer ' + token,
        )
    minutos = os.environ.get('ZAP_MAX_MIN', '5')
    try:
        zap.ascan.set_option_max_scan_duration_in_mins(minutos)
        zap.ascan.set_option_max_rule_duration_in_mins('1')
    except Exception as error:  # opción no disponible en esta versión: el escaneo sigue sin límite propio
        print('AVISO: no se pudo acotar la duración del escaneo activo:', error)
    return zap, target
